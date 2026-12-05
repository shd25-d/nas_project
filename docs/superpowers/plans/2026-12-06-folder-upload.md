# Folder selection upload

User requested selecting a folder and preserving its name and descendant file/folder paths while uploading. Existing file uploads, no-overwrite behavior, authentication, mergerfs support and ZIP downloads remain in place.

## Implementation

- Add file/folder choices under the existing 업로드 button, keeping the mobile toolbar compact.
- Use the browser directory picker and `webkitRelativePath`; validate the entire selected file list before making changes. Display relative paths in the upload status panel.
- `POST /api/folders/ensure` uses existing authentication and CSRF checks and safely creates/reuses ancestor directories with descriptor-relative traversal and no-follow flags. Validate all components before creation; do not replace an existing file or follow a symlink.
- Create each needed parent once per batch, then stream each file through the existing upload endpoint, preserving mergerfs publication and per-file size limits.
- Existing folders merge; existing files fail without overwriting, while other files continue. Cancellation retains already completed files and folders. Folder-level atomic rollback/resume is outside scope.
- Directory picker empty-folder and browser support limitations are explained in README. Folder drag/drop remains outside scope; its error points to the folder picker.

## Verification

- API tests first failed on missing endpoint, then full backend suite passed 65 tests. Coverage includes Unicode nested paths, idempotence, concurrent preparation, CSRF/auth, reserved/unsafe paths, existing files and symlink escape prevention.
- Real browser tests first failed on missing folder picker. Fixture directories contain duplicate basenames at different depths and Unicode names; tests verify saved bytes and preservation of colliding existing files.
- Full browser suite: 11 passed, including the real directory chooser and existing mobile/viewer checks. TypeScript/Vite production build and Docker image build passed.
- Disposable non-root Docker integration passed folder path preparation/upload, streaming, DOCX, ZIP, Range and restart persistence. Real mergerfs 2.33.5 with two branches and `epmfs` passed nested folder uploads, byte equality and no-overwrite collision checks while native exclusive rename returned EINVAL.
- Independent implementation review found no material issues in path validation, symlink protection, directory merging, cancellation and file collision behavior.
- Build-time dependency audit identified DOMPurify advisories; updated the pinned version from 3.4.17 to 3.5.1. Rebuilt and reran browser tests; npm audit reports zero vulnerabilities.
