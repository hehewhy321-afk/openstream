//! In-place Matroska (MKV) chained `SeekHead` -> `SeekHead` -> `Cues` patcher.
//!
//! Some release muxes (notably `mkvmerge`/FSLv2 4K & 1080p MKVs) emit a placeholder
//! `SeekHead #1` at the start of the `Segment` whose only entry points to a second
//! `SeekHead #2` at EOF, where the real `Cues` offset lives. Stock Media3
//! `MatroskaExtractor` does not follow chained `SeekHead` entries, marking the
//! entire file `SeekMap.Unseekable`.
//!
//! Patching that single `Seek` entry in-place (`SeekID` -> `Cues`, `SeekPosition` ->
//! big-endian left-padded `cues_rel_pos` of identical byte width) preserves exact
//! byte offsets and `Content-Length` across the entire file while enabling instant
//! native seeking in ExoPlayer and every other Matroska player.

const ID_EBML: u32 = 0x1A45_DFA3;
const ID_SEGMENT: u32 = 0x1853_8067;
const ID_SEEK_HEAD: u32 = 0x114D_9B74;
const ID_SEEK: u32 = 0x4DBB;
const ID_SEEK_ID: u32 = 0x53AB;
const ID_SEEK_POSITION: u32 = 0x53AC;
const ID_CUES: u32 = 0x1C53_BB6B;
const ID_CLUSTER: u32 = 0x1F43_B675;

const CUES_ID_BYTES: [u8; 4] = [0x1C, 0x53, 0xBB, 0x6B];
const SEEK_HEAD_ID_BYTES: [u8; 4] = [0x11, 0x4D, 0x9B, 0x74];

const MAX_HEADER_SCAN_BYTES: usize = 65_536;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChainedSeekHeadInfo {
    pub segment_data_offset: u64,
    pub second_seekhead_abs_offset: u64,
    pub seek_id_patch_offset: usize,
    pub seek_pos_patch_offset: usize,
    pub seek_pos_len: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chunk0SeekPatch {
    pub seek_id_offset: usize,
    pub seek_pos_offset: usize,
    pub cues_pos_bytes: Vec<u8>,
}

impl Chunk0SeekPatch {
    /// Builds an in-place patch replacing the chained `SeekHead` entry with `Cues`
    /// only when `cues_rel_pos` fits inside the existing `SeekPosition` byte width.
    pub fn build_patch(info: &ChainedSeekHeadInfo, cues_rel_pos: u64) -> Option<Self> {
        let len = info.seek_pos_len;
        if !(1..=8).contains(&len) {
            return None;
        }
        if len < 8 && cues_rel_pos >= (1u64 << (len * 8)) {
            return None;
        }
        let full_be = cues_rel_pos.to_be_bytes();
        let cues_pos_bytes = full_be[8 - len..].to_vec();
        Some(Self {
            seek_id_offset: info.seek_id_patch_offset,
            seek_pos_offset: info.seek_pos_patch_offset,
            cues_pos_bytes,
        })
    }

    /// Overwrites the `SeekID` and `SeekPosition` fields inside chunk 0 with exact same lengths.
    pub fn apply(&self, chunk0: &mut [u8]) {
        if self
            .seek_id_offset
            .checked_add(4)
            .is_some_and(|end| end <= chunk0.len())
            && self
                .seek_pos_offset
                .checked_add(self.cues_pos_bytes.len())
                .is_some_and(|end| end <= chunk0.len())
        {
            chunk0[self.seek_id_offset..self.seek_id_offset + 4].copy_from_slice(&CUES_ID_BYTES);
            chunk0[self.seek_pos_offset..self.seek_pos_offset + self.cues_pos_bytes.len()]
                .copy_from_slice(&self.cues_pos_bytes);
        }
    }
}

/// Reads an EBML element ID keeping the leading VINT marker bit.
fn read_element_id(data: &[u8], offset: usize) -> Option<(u32, usize)> {
    let first = *data.get(offset)?;
    if first == 0 {
        return None;
    }
    let width = first.leading_zeros() as usize + 1;
    if width > 4 || offset.checked_add(width)? > data.len() {
        return None;
    }
    let mut id: u32 = 0;
    for &b in &data[offset..offset + width] {
        id = (id << 8) | u32::from(b);
    }
    Some((id, width))
}

/// Reads an EBML VINT data size, returning `(Some(size), width)` for known sizes
/// or `(None, width)` for the reserved "unknown size" encoding (all 1-bits).
fn read_vint_size(data: &[u8], offset: usize) -> Option<(Option<u64>, usize)> {
    let first = *data.get(offset)?;
    if first == 0 {
        return None;
    }
    let width = first.leading_zeros() as usize + 1;
    if width > 8 || offset.checked_add(width)? > data.len() {
        return None;
    }
    let mask = if width == 8 {
        0u8
    } else {
        0xFFu8 >> width
    };
    let mut value = u64::from(first & mask);
    let mut all_ones = (first & mask) == mask;
    for &b in &data[offset + 1..offset + width] {
        value = (value << 8) | u64::from(b);
        if b != 0xFF {
            all_ones = false;
        }
    }
    if all_ones {
        Some((None, width))
    } else {
        Some((Some(value), width))
    }
}

fn read_uint_be(bytes: &[u8]) -> Option<u64> {
    if bytes.is_empty() || bytes.len() > 8 {
        return None;
    }
    let mut value = 0u64;
    for &b in bytes {
        value = (value << 8) | u64::from(b);
    }
    Some(value)
}

/// Inspects chunk 0 of a media stream for a Matroska chained `SeekHead #1 -> SeekHead #2`
/// layout lacking any direct `Cues` pointer.
pub fn inspect_chunk0_for_chained_seekhead(chunk0: &[u8]) -> Option<ChainedSeekHeadInfo> {
    if chunk0.len() < 16 || chunk0[0..4] != ID_EBML.to_be_bytes() {
        return None;
    }

    // Skip EBML header
    let (ebml_id, ebml_id_len) = read_element_id(chunk0, 0)?;
    if ebml_id != ID_EBML {
        return None;
    }
    let (ebml_size_opt, ebml_sz_len) = read_vint_size(chunk0, ebml_id_len)?;
    let ebml_size = usize::try_from(ebml_size_opt?).ok()?;
    let seg_offset = ebml_id_len.checked_add(ebml_sz_len)?.checked_add(ebml_size)?;

    // Locate Segment header
    let (seg_id, seg_id_len) = read_element_id(chunk0, seg_offset)?;
    if seg_id != ID_SEGMENT {
        return None;
    }
    let (_seg_size_opt, seg_sz_len) = read_vint_size(chunk0, seg_offset + seg_id_len)?;
    let seg_data_offset = seg_offset.checked_add(seg_id_len)?.checked_add(seg_sz_len)?;

    let scan_end = chunk0
        .len()
        .min(seg_data_offset.saturating_add(MAX_HEADER_SCAN_BYTES));
    let mut pos = seg_data_offset;
    let mut candidate: Option<(usize, usize, usize, u64)> = None;

    while pos < scan_end {
        let Some((id, id_len)) = read_element_id(chunk0, pos) else {
            break;
        };
        let Some((size_opt, sz_len)) = read_vint_size(chunk0, pos + id_len) else {
            break;
        };
        let elem_start = pos + id_len + sz_len;
        if id == ID_CUES {
            return None;
        }
        if id == ID_CLUSTER {
            break;
        }
        let Some(size_u64) = size_opt else {
            break;
        };
        let Ok(elem_size) = usize::try_from(size_u64) else {
            break;
        };
        let Some(elem_end) = elem_start.checked_add(elem_size) else {
            break;
        };
        if elem_end > chunk0.len() {
            break;
        }

        if id == ID_SEEK_HEAD {
            let (has_direct_cues, first_seekhead) =
                parse_seekhead_entries(chunk0, elem_start, elem_end);
            if has_direct_cues {
                return None;
            }
            if candidate.is_none() {
                candidate = first_seekhead;
            }
        }

        pos = elem_end;
    }

    let (seek_id_patch_offset, seek_pos_patch_offset, seek_pos_len, second_rel_pos) = candidate?;
    let seg_data_offset_u64 = seg_data_offset as u64;
    let second_seekhead_abs_offset = seg_data_offset_u64.checked_add(second_rel_pos)?;

    Some(ChainedSeekHeadInfo {
        segment_data_offset: seg_data_offset_u64,
        second_seekhead_abs_offset,
        seek_id_patch_offset,
        seek_pos_patch_offset,
        seek_pos_len,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SeekHeadLookup {
    Cues(u64),
    NextSeekHead(u64),
    None,
}

/// Scans a secondary `SeekHead` fetched from the stream and returns `Cues(rel_pos)`
/// if present, otherwise `NextSeekHead(rel_pos)` to follow multi-hop `SeekHead` chains.
pub fn inspect_seekhead_tail(tail_bytes: &[u8]) -> SeekHeadLookup {
    let search_limit = tail_bytes.len().min(64);
    let mut start = None;
    for i in 0..search_limit {
        if tail_bytes[i..].starts_with(&SEEK_HEAD_ID_BYTES) {
            start = Some(i);
            break;
        }
    }
    let Some(sh_offset) = start else {
        return SeekHeadLookup::None;
    };
    let Some((sh_id, sh_id_len)) = read_element_id(tail_bytes, sh_offset) else {
        return SeekHeadLookup::None;
    };
    if sh_id != ID_SEEK_HEAD {
        return SeekHeadLookup::None;
    }
    let Some((sh_size_opt, sh_sz_len)) = read_vint_size(tail_bytes, sh_offset + sh_id_len) else {
        return SeekHeadLookup::None;
    };
    let (Some(sh_start), Some(sh_size_u64)) = (
        sh_offset.checked_add(sh_id_len).and_then(|v| v.checked_add(sh_sz_len)),
        sh_size_opt,
    ) else {
        return SeekHeadLookup::None;
    };
    let Ok(sh_size) = usize::try_from(sh_size_u64) else {
        return SeekHeadLookup::None;
    };
    let Some(sh_end_raw) = sh_start.checked_add(sh_size) else {
        return SeekHeadLookup::None;
    };
    let sh_end = sh_end_raw.min(tail_bytes.len());

    let mut pos = sh_start;
    let mut next_seekhead: Option<u64> = None;
    while pos < sh_end {
        let Some((id, id_len)) = read_element_id(tail_bytes, pos) else {
            break;
        };
        let Some((size_opt, sz_len)) = read_vint_size(tail_bytes, pos + id_len) else {
            break;
        };
        let elem_start = pos + id_len + sz_len;
        let Some(size_u64) = size_opt else {
            break;
        };
        let Ok(elem_size) = usize::try_from(size_u64) else {
            break;
        };
        let Some(elem_end_raw) = elem_start.checked_add(elem_size) else {
            break;
        };
        let elem_end = elem_end_raw.min(sh_end);

        if id == ID_SEEK {
            let mut sub_pos = elem_start;
            let mut is_cues = false;
            let mut is_seekhead = false;
            let mut seek_pos_val: Option<u64> = None;

            while sub_pos < elem_end {
                let Some((sid, sid_len)) = read_element_id(tail_bytes, sub_pos) else {
                    break;
                };
                let Some((ssz_opt, ssz_len)) = read_vint_size(tail_bytes, sub_pos + sid_len) else {
                    break;
                };
                let sub_start = sub_pos + sid_len + ssz_len;
                let Some(ssz_u64) = ssz_opt else {
                    break;
                };
                let Ok(ssz) = usize::try_from(ssz_u64) else {
                    break;
                };
                let Some(sub_end_raw) = sub_start.checked_add(ssz) else {
                    break;
                };
                let sub_end = sub_end_raw.min(elem_end);

                if sid == ID_SEEK_ID && ssz == 4 {
                    if tail_bytes[sub_start..sub_end] == CUES_ID_BYTES {
                        is_cues = true;
                    } else if tail_bytes[sub_start..sub_end] == SEEK_HEAD_ID_BYTES {
                        is_seekhead = true;
                    }
                } else if sid == ID_SEEK_POSITION {
                    seek_pos_val = read_uint_be(&tail_bytes[sub_start..sub_end]);
                }

                sub_pos = sub_end;
            }

            if is_cues {
                if let Some(cues_pos) = seek_pos_val {
                    return SeekHeadLookup::Cues(cues_pos);
                }
            } else if is_seekhead && next_seekhead.is_none() {
                next_seekhead = seek_pos_val;
            }
        }

        pos = elem_end;
    }

    match next_seekhead {
        Some(next_pos) => SeekHeadLookup::NextSeekHead(next_pos),
        None => SeekHeadLookup::None,
    }
}

/// Scans a secondary `SeekHead` fetched from EOF and returns the relative `SeekPosition`
/// of the `Cues` (`0x1C53BB6B`) entry if present.
#[cfg(test)]
pub fn extract_cues_rel_pos_from_seekhead(tail_bytes: &[u8]) -> Option<u64> {
    match inspect_seekhead_tail(tail_bytes) {
        SeekHeadLookup::Cues(pos) => Some(pos),
        _ => None,
    }
}

/// Returns `(has_direct_cues, first_seekhead_entry)` where `first_seekhead_entry` is
/// `(seek_id_patch_offset, seek_pos_patch_offset, seek_pos_len, second_rel_pos)`.
fn parse_seekhead_entries(
    data: &[u8],
    sh_start: usize,
    sh_end: usize,
) -> (bool, Option<(usize, usize, usize, u64)>) {
    let mut pos = sh_start;
    let mut first_seekhead = None;

    while pos < sh_end {
        let Some((id, id_len)) = read_element_id(data, pos) else {
            break;
        };
        let Some((size_opt, sz_len)) = read_vint_size(data, pos + id_len) else {
            break;
        };
        let elem_start = pos + id_len + sz_len;
        let Some(size_u64) = size_opt else {
            break;
        };
        let Ok(elem_size) = usize::try_from(size_u64) else {
            break;
        };
        let Some(elem_end) = elem_start.checked_add(elem_size) else {
            break;
        };
        if elem_end > sh_end {
            break;
        }

        if id == ID_SEEK {
            let mut sub_pos = elem_start;
            let mut is_cues = false;
            let mut seekhead_id_off: Option<usize> = None;
            let mut seek_pos_off: Option<usize> = None;
            let mut seek_pos_len: usize = 0;
            let mut seek_pos_val: Option<u64> = None;

            while sub_pos < elem_end {
                let Some((sid, sid_len)) = read_element_id(data, sub_pos) else {
                    break;
                };
                let Some((ssz_opt, ssz_len)) = read_vint_size(data, sub_pos + sid_len) else {
                    break;
                };
                let sub_start = sub_pos + sid_len + ssz_len;
                let Some(ssz_u64) = ssz_opt else {
                    break;
                };
                let Ok(ssz) = usize::try_from(ssz_u64) else {
                    break;
                };
                let Some(sub_end) = sub_start.checked_add(ssz) else {
                    break;
                };
                if sub_end > elem_end {
                    break;
                }

                if sid == ID_SEEK_ID && ssz == 4 {
                    let slice = &data[sub_start..sub_end];
                    if slice == CUES_ID_BYTES {
                        is_cues = true;
                    } else if slice == SEEK_HEAD_ID_BYTES {
                        seekhead_id_off = Some(sub_start);
                    }
                } else if sid == ID_SEEK_POSITION && (1..=8).contains(&ssz) {
                    seek_pos_off = Some(sub_start);
                    seek_pos_len = ssz;
                    seek_pos_val = read_uint_be(&data[sub_start..sub_end]);
                }

                sub_pos = sub_end;
            }

            if is_cues {
                return (true, None);
            }
            if first_seekhead.is_none() {
                if let (Some(id_off), Some(pos_off), Some(rel_pos)) =
                    (seekhead_id_off, seek_pos_off, seek_pos_val)
                {
                    first_seekhead = Some((id_off, pos_off, seek_pos_len, rel_pos));
                }
            }
        }

        pos = elem_end;
    }

    (false, first_seekhead)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_seek_entry(target_id: [u8; 4], pos_be: &[u8]) -> Vec<u8> {
        let mut entry = Vec::new();
        entry.extend_from_slice(&[0x53, 0xAB, 0x84]); // SeekID len=4
        entry.extend_from_slice(&target_id);
        entry.extend_from_slice(&[0x53, 0xAC, 0x80 | (pos_be.len() as u8)]); // SeekPosition
        entry.extend_from_slice(pos_be);

        let mut out = Vec::new();
        out.extend_from_slice(&[0x4D, 0xBB, 0x80 | (entry.len() as u8)]);
        out.extend_from_slice(&entry);
        out
    }

    fn build_test_mkv(seek_entries: &[Vec<u8>]) -> Vec<u8> {
        let mut out = Vec::new();
        // Minimal EBML header: 1A 45 DF A3 81 00
        out.extend_from_slice(&[0x1A, 0x45, 0xDF, 0xA3, 0x81, 0x00]);
        // Segment header with 8-byte size field (unknown size placeholder)
        out.extend_from_slice(&[0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]);

        let mut sh_body = Vec::new();
        for e in seek_entries {
            sh_body.extend_from_slice(e);
        }
        out.extend_from_slice(&SEEK_HEAD_ID_BYTES);
        out.push(0x80 | (sh_body.len() as u8));
        out.extend_from_slice(&sh_body);
        // Padding Void element matching mkvmerge output
        out.extend_from_slice(&[0xEC, 0x88, 0, 0, 0, 0, 0, 0, 0, 0]);
        out
    }

    #[test]
    fn non_mkv_returns_none() {
        assert!(inspect_chunk0_for_chained_seekhead(b"\x00\x00\x00\x18ftypmp4200000000").is_none());
        assert!(inspect_chunk0_for_chained_seekhead(b"").is_none());
    }

    #[test]
    fn direct_cues_in_seekhead1_returns_none() {
        let mkv = build_test_mkv(&[build_seek_entry(CUES_ID_BYTES, &[0x02, 0xC5, 0x01, 0x77, 0x01])]);
        assert!(inspect_chunk0_for_chained_seekhead(&mkv).is_none());
    }

    #[test]
    fn patches_chained_seekhead_to_cues_in_place() {
        let second_rel: u64 = 0x02_C5_03_CF_4A;
        let cues_rel: u64 = 0x02_C5_01_77_01;

        let mut chunk0 = build_test_mkv(&[build_seek_entry(
            SEEK_HEAD_ID_BYTES,
            &[0x02, 0xC5, 0x03, 0xCF, 0x4A],
        )]);
        let orig_len = chunk0.len();

        let info = inspect_chunk0_for_chained_seekhead(&chunk0)
            .expect("expected chained SeekHead info");
        assert_eq!(info.segment_data_offset, 18); // 6-byte EBML + 12-byte Segment header
        assert_eq!(info.second_seekhead_abs_offset, 18 + second_rel);
        assert_eq!(info.seek_pos_len, 5);

        // Simulated EOF SeekHead #2 containing Cues + Tracks entries
        let mut sh2_body = Vec::new();
        sh2_body.extend_from_slice(&build_seek_entry(CUES_ID_BYTES, &[0x02, 0xC5, 0x01, 0x77, 0x01]));
        sh2_body.extend_from_slice(&build_seek_entry([0x16, 0x54, 0xAE, 0x6B], &[0xE8]));
        let mut tail = Vec::new();
        tail.extend_from_slice(&SEEK_HEAD_ID_BYTES);
        tail.push(0x80 | (sh2_body.len() as u8));
        tail.extend_from_slice(&sh2_body);

        let parsed_cues_rel =
            extract_cues_rel_pos_from_seekhead(&tail).expect("expected Cues rel pos");
        assert_eq!(parsed_cues_rel, cues_rel);

        let patch = Chunk0SeekPatch::build_patch(&info, parsed_cues_rel)
            .expect("expected valid in-place patch");
        patch.apply(&mut chunk0);

        assert_eq!(chunk0.len(), orig_len);
        assert_eq!(&chunk0[info.seek_id_patch_offset..info.seek_id_patch_offset + 4], &CUES_ID_BYTES);
        assert_eq!(
            &chunk0[info.seek_pos_patch_offset..info.seek_pos_patch_offset + 5],
            &[0x02, 0xC5, 0x01, 0x77, 0x01]
        );
        // Re-inspecting patched chunk 0 now sees direct Cues pointer and returns None.
        assert!(inspect_chunk0_for_chained_seekhead(&chunk0).is_none());
    }

    #[test]
    fn follows_three_hop_seekhead_chain() {
        // SeekHead #2 (matching 720p MKV) points to SeekHead #3 instead of Cues
        let mut sh2_body = Vec::new();
        sh2_body.extend_from_slice(&build_seek_entry(
            SEEK_HEAD_ID_BYTES,
            &[0x21, 0x16, 0x68, 0x93],
        ));
        sh2_body.extend_from_slice(&build_seek_entry([0x12, 0x54, 0xC3, 0x67], &[0x21, 0x16, 0xCE, 0x5D]));
        let mut sh2 = Vec::new();
        sh2.extend_from_slice(&SEEK_HEAD_ID_BYTES);
        sh2.push(0x80 | (sh2_body.len() as u8));
        sh2.extend_from_slice(&sh2_body);

        assert_eq!(
            inspect_seekhead_tail(&sh2),
            SeekHeadLookup::NextSeekHead(0x21_16_68_93)
        );
    }
}
