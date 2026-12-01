use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn read_ver_str(root: &Path) -> String {
    fs::read_to_string(root.join("VERSION"))
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "2.0.0".to_string())
}

fn parse_version(raw: &str) -> [u16; 4] {
    let parts: Vec<u16> = raw.trim().split('.').filter_map(|p| p.parse::<u16>().ok()).collect();
    [
        *parts.first().unwrap_or(&2),
        *parts.get(1).unwrap_or(&0),
        *parts.get(2).unwrap_or(&0),
        0,
    ]
}

fn build_manifest(ver_str: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1">
  <assemblyIdentity version="{ver}.0" name="PearMind.Win11.Uninstaller" />
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application><supportedOS Id="{{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}}" /></application>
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
"#,
        ver = ver_str
    )
}

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest_dir.parent().unwrap().parent().unwrap();
    let ver_str = read_ver_str(root);
    assert_eq!(
        env!("CARGO_PKG_VERSION"),
        ver_str,
        "Workspace Cargo.toml version must match VERSION file"
    );
    println!("cargo:rerun-if-changed={}", root.join("VERSION").display());
    println!("cargo:rerun-if-changed={}", root.join("build/PearMind.ico").display());

    let ver = parse_version(&ver_str);
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let rsrc_obj = out_dir.join("uninstaller_rsrc.o");
    let ico = root.join("build/PearMind.ico");
    let manifest = build_manifest(&ver_str);

    winres_coff::build_resource_obj(
        &rsrc_obj,
        if ico.exists() { Some(ico.as_path()) } else { None },
        Some(&manifest),
        ver,
        "梨想 PearMind 思维导图卸载程序",
        "梨想 PearMind",
    );
    println!("cargo:rustc-link-arg={}", rsrc_obj.display());
}
