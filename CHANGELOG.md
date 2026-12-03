# Changelog

本檔只記錄 repository evidence 可證實的狀態；尚未建立正式 release tag。

## Unreleased

### Added

- Publication documentation、development log 與 LUNARIS Journal。
- GitHub Actions CI 與 Pages deployment workflow。
- Pages-specific `/lunartide/` build mode。

### Changed

- BrowserRouter、manifest 與 service worker 支援 repository sub-path，同時保留 localhost `/` contract。
- Repository ignore rules涵蓋 credentials、reports、generated artifacts 與 local user data。

### Known limitations

- CSS minification workaround 仍啟用。
- 正式 public publication 受 license、asset rights 與 commit email metadata 阻擋。
