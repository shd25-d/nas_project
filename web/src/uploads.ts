export interface UploadTask {
  file: File;
  directory: string;
  displayName: string;
}

function validateComponent(name: string) {
  if (!name || name === '.' || name === '..' || name === '.nas-upload' || /[\\/\x00-\x1f\x7f]/.test(name) || new TextEncoder().encode(name).length > 255) {
    throw new Error('폴더 안에 업로드할 수 없는 이름이나 경로가 있습니다. 파일·폴더 이름을 확인하세요.');
  }
}

export function planUploads(files: File[], basePath: string, folder: boolean): UploadTask[] {
  return files.map((file) => {
    const relative = folder ? file.webkitRelativePath : file.name;
    if (!relative || (folder && !relative.includes('/'))) {
      throw new Error('브라우저에서 폴더 경로를 전달하지 못했습니다. 폴더 선택을 지원하는 브라우저에서 다시 시도하세요.');
    }
    const parts = relative.split('/');
    parts.forEach(validateComponent);
    if (parts[parts.length - 1] !== file.name) throw new Error('파일 이름과 폴더 경로가 일치하지 않습니다. 다시 선택하세요.');
    const directory = [basePath, ...parts.slice(0, -1)].filter(Boolean).join('/');
    if ([directory, file.name].join('/').length > 4096) throw new Error('폴더 경로가 너무 깁니다. 하위 폴더를 나누어 올려주세요.');
    return { file, directory, displayName: relative };
  });
}
