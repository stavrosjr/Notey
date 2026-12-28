export function measureMediaDimensions(
  file: Blob,
  kind: 'image' | 'video' | 'pdf' | 'audio' | 'file'
): Promise<{ width?: number; height?: number }> {
  if (kind !== 'image' && kind !== 'video') {
    return Promise.resolve({});
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const cleanup = () => URL.revokeObjectURL(url);

    if (kind === 'image') {
      const img = new Image();
      img.onload = () => {
        const result = { width: img.naturalWidth, height: img.naturalHeight };
        cleanup();
        resolve(result);
      };
      img.onerror = () => {
        cleanup();
        resolve({});
      };
      img.src = url;
      return;
    }

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const result = { width: video.videoWidth || undefined, height: video.videoHeight || undefined };
      cleanup();
      resolve(result);
    };
    video.onerror = () => {
      cleanup();
      resolve({});
    };
    video.src = url;
  });
}

export function triggerFileDownloadFromBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'notey-file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
