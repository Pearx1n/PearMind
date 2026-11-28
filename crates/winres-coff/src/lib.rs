use std::fs;
use std::path::Path;

struct ResEntry {
    id: u32,
    data: Vec<u8>,
}

struct ResTypeGroup {
    type_id: u32,
    entries: Vec<ResEntry>,
}

pub fn build_resource_obj(
    out_obj: &Path,
    ico_path: Option<&Path>,
    manifest_xml: Option<&str>,
    version_quad: [u16; 4],
    file_desc: &str,
    product_name: &str,
) {
    let mut groups: Vec<ResTypeGroup> = Vec::new();

    if let Some(ico) = ico_path {
        if let Ok(ico_bytes) = fs::read(ico) {
            if let Some((icon_entries, grp_bytes)) = parse_ico_to_resources(&ico_bytes) {
                groups.push(ResTypeGroup { type_id: 3, entries: icon_entries }); // RT_ICON
                groups.push(ResTypeGroup {
                    type_id: 14, // RT_GROUP_ICON
                    entries: vec![ResEntry { id: 1, data: grp_bytes }],
                });
            }
        }
    }

    let ver_bytes = build_version_info(version_quad, file_desc, product_name);
    groups.push(ResTypeGroup {
        type_id: 16, // RT_VERSION
        entries: vec![ResEntry { id: 1, data: ver_bytes }],
    });

    if let Some(manifest) = manifest_xml {
        groups.push(ResTypeGroup {
            type_id: 24, // RT_MANIFEST
            entries: vec![ResEntry { id: 1, data: manifest.as_bytes().to_vec() }],
        });
    }

    groups.sort_by_key(|g| g.type_id);
    for g in &mut groups {
        g.entries.sort_by_key(|e| e.id);
    }

    let coff = emit_coff_rsrc(&groups);
    if let Some(parent) = out_obj.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(out_obj, coff).expect("write coff rsrc");
}

fn parse_ico_to_resources(ico: &[u8]) -> Option<(Vec<ResEntry>, Vec<u8>)> {
    if ico.len() < 6 {
        return None;
    }
    let count = u16::from_le_bytes([ico[4], ico[5]]) as usize;
    if ico.len() < 6 + count * 16 {
        return None;
    }

    let mut icons = Vec::with_capacity(count);
    let mut grp = Vec::with_capacity(6 + count * 14);
    grp.extend_from_slice(&ico[0..6]);

    for i in 0..count {
        let off = 6 + i * 16;
        let dir = &ico[off..off + 16];
        let size = u32::from_le_bytes([dir[8], dir[9], dir[10], dir[11]]) as usize;
        let img_off = u32::from_le_bytes([dir[12], dir[13], dir[14], dir[15]]) as usize;
        if img_off + size > ico.len() {
            return None;
        }
        let res_id = (i + 1) as u16;
        icons.push(ResEntry {
            id: res_id as u32,
            data: ico[img_off..img_off + size].to_vec(),
        });
        grp.extend_from_slice(&dir[0..12]);
        grp.extend_from_slice(&res_id.to_le_bytes());
    }

    Some((icons, grp))
}

fn push_utf16_nul(buf: &mut Vec<u8>, s: &str) {
    for u in s.encode_utf16() {
        buf.extend_from_slice(&u.to_le_bytes());
    }
    buf.extend_from_slice(&0u16.to_le_bytes());
}

fn pad4(buf: &mut Vec<u8>) {
    while buf.len() % 4 != 0 {
        buf.push(0);
    }
}

fn build_version_struct<F: FnOnce(&mut Vec<u8>)>(key: &str, value: &[u8], val_type: u16, children: F) -> Vec<u8> {
    let mut buf = Vec::new();
    buf.extend_from_slice(&0u16.to_le_bytes()); // wLength placeholder
    buf.extend_from_slice(&(value.len() as u16).to_le_bytes()); // wValueLength (bytes for binary, chars for str? wait: for binary it's byte len, for string it's utf16 code units!)
    buf.extend_from_slice(&val_type.to_le_bytes());
    push_utf16_nul(&mut buf, key);
    pad4(&mut buf);
    if !value.is_empty() {
        buf.extend_from_slice(value);
        pad4(&mut buf);
    }
    children(&mut buf);
    let total = buf.len() as u16;
    buf[0..2].copy_from_slice(&total.to_le_bytes());
    buf
}

fn build_string_pair(key: &str, val: &str) -> Vec<u8> {
    let mut vbytes = Vec::new();
    push_utf16_nul(&mut vbytes, val);
    let chars = (vbytes.len() / 2) as u16;
    let mut buf = Vec::new();
    buf.extend_from_slice(&0u16.to_le_bytes());
    buf.extend_from_slice(&chars.to_le_bytes());
    buf.extend_from_slice(&1u16.to_le_bytes()); // text
    push_utf16_nul(&mut buf, key);
    pad4(&mut buf);
    buf.extend_from_slice(&vbytes);
    pad4(&mut buf);
    let total = buf.len() as u16;
    buf[0..2].copy_from_slice(&total.to_le_bytes());
    buf
}

fn build_version_info(v: [u16; 4], desc: &str, product: &str) -> Vec<u8> {
    let ver_str = format!("{}.{}.{}.{}", v[0], v[1], v[2], v[3]);

    // VS_FIXEDFILEINFO (52 bytes)
    let mut ffi = Vec::with_capacity(52);
    ffi.extend_from_slice(&0xFEEF_04Bdu32.to_le_bytes()); // dwSignature
    ffi.extend_from_slice(&0x0001_0000u32.to_le_bytes()); // dwStrucVersion
    ffi.extend_from_slice(&(((v[0] as u32) << 16) | (v[1] as u32)).to_le_bytes()); // dwFileVersionMS
    ffi.extend_from_slice(&(((v[2] as u32) << 16) | (v[3] as u32)).to_le_bytes()); // dwFileVersionLS
    ffi.extend_from_slice(&(((v[0] as u32) << 16) | (v[1] as u32)).to_le_bytes()); // dwProductVersionMS
    ffi.extend_from_slice(&(((v[2] as u32) << 16) | (v[3] as u32)).to_le_bytes()); // dwProductVersionLS
    ffi.extend_from_slice(&0x3Fu32.to_le_bytes()); // dwFileFlagsMask
    ffi.extend_from_slice(&0u32.to_le_bytes()); // dwFileFlags
    ffi.extend_from_slice(&0x0004_0004u32.to_le_bytes()); // VOS_NT_WINDOWS32
    ffi.extend_from_slice(&1u32.to_le_bytes()); // VFT_APP
    ffi.extend_from_slice(&0u32.to_le_bytes());
    ffi.extend_from_slice(&0u32.to_le_bytes());
    ffi.extend_from_slice(&0u32.to_le_bytes());

    let string_table = build_version_struct("080404B0", &[], 1, |b| {
        b.extend_from_slice(&build_string_pair("CompanyName", "PearMind Studio (梨想)"));
        b.extend_from_slice(&build_string_pair("FileDescription", desc));
        b.extend_from_slice(&build_string_pair("FileVersion", &ver_str));
        b.extend_from_slice(&build_string_pair("ProductName", product));
        b.extend_from_slice(&build_string_pair("ProductVersion", &ver_str));
    });
    let sfi = build_version_struct("StringFileInfo", &[], 1, |b| {
        b.extend_from_slice(&string_table);
    });
    let var_val = [0x04u8, 0x08, 0xB0, 0x04]; // 0x0804, 0x04B0 (1200)
    let var_entry = build_version_struct("Translation", &var_val, 0, |_| {});
    let vfi = build_version_struct("VarFileInfo", &[], 1, |b| {
        b.extend_from_slice(&var_entry);
    });

    build_version_struct("VS_VERSION_INFO", &ffi, 0, |b| {
        b.extend_from_slice(&sfi);
        b.extend_from_slice(&vfi);
    })
}

fn write_dir_header(buf: &mut Vec<u8>, id_count: u16) {
    buf.extend_from_slice(&0u32.to_le_bytes()); // Characteristics
    buf.extend_from_slice(&0u32.to_le_bytes()); // TimeDateStamp
    buf.extend_from_slice(&0u16.to_le_bytes()); // MajorVersion
    buf.extend_from_slice(&0u16.to_le_bytes()); // MinorVersion
    buf.extend_from_slice(&0u16.to_le_bytes()); // NumberOfNamedEntries
    buf.extend_from_slice(&id_count.to_le_bytes()); // NumberOfIdEntries
}

fn emit_coff_rsrc(groups: &[ResTypeGroup]) -> Vec<u8> {
    let mut rsrc = Vec::new();
    let total_entries: usize = groups.iter().map(|g| g.entries.len()).sum();

    // Compute exact directory offsets
    let root_dir_off = 0usize;
    let root_size = 16 + groups.len() * 8;

    let mut type_dir_offs = Vec::with_capacity(groups.len());
    let mut cur = root_dir_off + root_size;
    for g in groups {
        type_dir_offs.push(cur);
        cur += 16 + g.entries.len() * 8;
    }

    let mut lang_dir_offs = Vec::with_capacity(total_entries);
    for g in groups {
        for _ in &g.entries {
            lang_dir_offs.push(cur);
            cur += 16 + 8;
        }
    }

    let mut data_entry_offs = Vec::with_capacity(total_entries);
    for _ in 0..total_entries {
        data_entry_offs.push(cur);
        cur += 16;
    }

    // Reserve directory & data entry tables
    rsrc.resize(cur, 0);

    // Fill Root Directory
    {
        let mut hdr = Vec::with_capacity(16);
        write_dir_header(&mut hdr, groups.len() as u16);
        rsrc[0..16].copy_from_slice(&hdr);
        for (gi, g) in groups.iter().enumerate() {
            let eoff = 16 + gi * 8;
            rsrc[eoff..eoff + 4].copy_from_slice(&g.type_id.to_le_bytes());
            rsrc[eoff + 4..eoff + 8].copy_from_slice(&(0x8000_0000u32 | type_dir_offs[gi] as u32).to_le_bytes());
        }
    }

    // Fill Type Directories, Lang Directories, Data Entries & Payloads
    let mut flat_idx = 0usize;
    let mut reloc_offsets = Vec::with_capacity(total_entries);
    for (gi, g) in groups.iter().enumerate() {
        let t_off = type_dir_offs[gi];
        let mut hdr = Vec::with_capacity(16);
        write_dir_header(&mut hdr, g.entries.len() as u16);
        rsrc[t_off..t_off + 16].copy_from_slice(&hdr);

        for (ei, entry) in g.entries.iter().enumerate() {
            let te_off = t_off + 16 + ei * 8;
            rsrc[te_off..te_off + 4].copy_from_slice(&entry.id.to_le_bytes());
            rsrc[te_off + 4..te_off + 8].copy_from_slice(&(0x8000_0000u32 | lang_dir_offs[flat_idx] as u32).to_le_bytes());

            let l_off = lang_dir_offs[flat_idx];
            let mut lhdr = Vec::with_capacity(16);
            write_dir_header(&mut lhdr, 1);
            rsrc[l_off..l_off + 16].copy_from_slice(&lhdr);
            rsrc[l_off + 16..l_off + 20].copy_from_slice(&0x0804u32.to_le_bytes()); // zh-CN
            rsrc[l_off + 20..l_off + 24].copy_from_slice(&(data_entry_offs[flat_idx] as u32).to_le_bytes());

            pad4(&mut rsrc);
            let payload_off = rsrc.len() as u32;
            rsrc.extend_from_slice(&entry.data);
            pad4(&mut rsrc);

            let de_off = data_entry_offs[flat_idx];
            rsrc[de_off..de_off + 4].copy_from_slice(&payload_off.to_le_bytes());
            rsrc[de_off + 4..de_off + 8].copy_from_slice(&(entry.data.len() as u32).to_le_bytes());
            // CodePage=0, Reserved=0 already zeroed
            reloc_offsets.push(de_off as u32);
            flat_idx += 1;
        }
    }

    // Build x86_64 COFF Object File
    let raw_data_ptr = 20u32 + 40u32;
    let reloc_ptr = raw_data_ptr + rsrc.len() as u32;
    let sym_ptr = reloc_ptr + (reloc_offsets.len() as u32) * 10u32;

    let mut obj = Vec::new();
    // COFF File Header (20 bytes)
    obj.extend_from_slice(&0x8664u16.to_le_bytes()); // Machine: AMD64
    obj.extend_from_slice(&1u16.to_le_bytes()); // NumberOfSections
    obj.extend_from_slice(&0u32.to_le_bytes()); // TimeDateStamp
    obj.extend_from_slice(&sym_ptr.to_le_bytes()); // PointerToSymbolTable
    obj.extend_from_slice(&1u32.to_le_bytes()); // NumberOfSymbols
    obj.extend_from_slice(&0u16.to_le_bytes()); // SizeOfOptionalHeader
    obj.extend_from_slice(&0u16.to_le_bytes()); // Characteristics

    // Section Header ".rsrc" (40 bytes)
    obj.extend_from_slice(b".rsrc\0\0\0");
    obj.extend_from_slice(&0u32.to_le_bytes()); // VirtualSize
    obj.extend_from_slice(&0u32.to_le_bytes()); // VirtualAddress
    obj.extend_from_slice(&(rsrc.len() as u32).to_le_bytes()); // SizeOfRawData
    obj.extend_from_slice(&raw_data_ptr.to_le_bytes()); // PointerToRawData
    obj.extend_from_slice(&reloc_ptr.to_le_bytes()); // PointerToRelocations
    obj.extend_from_slice(&0u32.to_le_bytes()); // PointerToLinenumbers
    obj.extend_from_slice(&(reloc_offsets.len() as u16).to_le_bytes()); // NumberOfRelocations
    obj.extend_from_slice(&0u16.to_le_bytes()); // NumberOfLinenumbers
    obj.extend_from_slice(&0x4000_0040u32.to_le_bytes()); // IMAGE_SCN_CNT_INITIALIZED_DATA | IMAGE_SCN_MEM_READ

    // Section Raw Data
    obj.extend_from_slice(&rsrc);

    // Relocations (IMAGE_REL_AMD64_ADDR32NB = 3)
    for va in reloc_offsets {
        obj.extend_from_slice(&va.to_le_bytes());
        obj.extend_from_slice(&0u32.to_le_bytes()); // SymbolTableIndex 0 (.rsrc)
        obj.extend_from_slice(&3u16.to_le_bytes()); // IMAGE_REL_AMD64_ADDR32NB
    }

    // Symbol Table (18 bytes) - ".rsrc" section symbol
    obj.extend_from_slice(b".rsrc\0\0\0");
    obj.extend_from_slice(&0u32.to_le_bytes()); // Value
    obj.extend_from_slice(&1i16.to_le_bytes()); // SectionNumber (1-based)
    obj.extend_from_slice(&0u16.to_le_bytes()); // Type
    obj.push(3); // IMAGE_SYM_CLASS_STATIC
    obj.push(0); // NumberOfAuxSymbols

    // String Table (4 bytes length = 4)
    obj.extend_from_slice(&4u32.to_le_bytes());
    obj
}
