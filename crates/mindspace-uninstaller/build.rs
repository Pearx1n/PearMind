use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn parse_version(root: &Path) -> [u16; 4] {
    let raw = fs::read_to_string(root.join("VERSION")).unwrap_or_else(|_| "2.0.0".to_string());
    let parts: Vec<u16> = raw.trim().split('.').filter_map(|p| p.parse::<u16>().ok()).collect();
    [
        *parts.first().unwrap_or(&2),
        *parts.get(1).unwrap_or(&0),
        *parts.get(2).unwrap_or(&0),
        0,
    ]
}

const MANIFEST: &str = r#"<?xml version="1.0" encoding="utf-8"?>
<assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1">
  <assemblyIdentity version="2.6.0.0" name="PearMind.Win11.Uninstaller" />
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}" /></application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*" />
    </dependentAssembly>
  </dependency>
</assembly>
"#;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest_dir.parent().unwrap().parent().unwrap();
    println!("cargo:rerun-if-changed={}", root.join("VERSION").display());
    println!("cargo:rerun-if-changed={}", root.join("build/PearMind.ico").display());

    let ver = parse_version(root);
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let rsrc_obj = out_dir.join("uninstaller_rsrc.o");
    let ico = root.join("build/PearMind.ico");

    winres_coff::build_resource_obj(
        &rsrc_obj,
        if ico.exists() { Some(ico.as_path()) } else { None },
        Some(MANIFEST),
        ver,
        "梨想 PearMind 思维导图卸载程序",
        "梨想 PearMind",
    );
    println!("cargo:rustc-link-arg={}", rsrc_obj.display());
}
