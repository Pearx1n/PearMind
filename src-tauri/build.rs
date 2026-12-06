use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn read_ver_str(root: &Path) -> String {
    fs::read_to_string(root.join("VERSION"))
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "2.8.0".to_string())
}

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest_dir.parent().unwrap();
    let ver_str = read_ver_str(root);
    assert_eq!(
        env!("CARGO_PKG_VERSION"),
        ver_str,
        "Workspace Cargo.toml version must match VERSION file"
    );
    println!("cargo:rustc-env=MINDSPACE_VERSION={}", ver_str);
    println!("cargo:rerun-if-changed={}", root.join("VERSION").display());
    println!("cargo:rerun-if-changed={}", root.join("CHANGELOG.md").display());
    tauri_build::build();
}
