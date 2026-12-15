const MAX_DATA_URL_BYTES = 700 * 1024; // 700KB strictly under Firestore 1MB limit

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지를 읽을 수 없습니다. 사진 파일만 선택해 주세요.'));
    };
    img.src = objectUrl;
  });
}

function renderScaledDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  mimeType: 'image/jpeg' | 'image/webp',
  quality: number,
): string {
  const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('이미지 압축을 처리할 수 없습니다.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL(mimeType, quality);
}

export async function compressStoryPhotoUnder700KB(
  file: File,
): Promise<{ dataUrl: string; sizeKB: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('사진 파일(PNG, JPG, WebP 등)만 업로드할 수 있습니다.');
  }

  const img = await loadImageFromFile(file);
  const dimensionSteps = [1280, 1080, 860, 640];
  const qualitySteps = [0.85, 0.72, 0.6, 0.48, 0.36];

  for (const dim of dimensionSteps) {
    for (const q of qualitySteps) {
      const dataUrl = renderScaledDataUrl(img, dim, 'image/jpeg', q);
      if (dataUrl.length <= MAX_DATA_URL_BYTES) {
        return {
          dataUrl,
          sizeKB: Math.round(dataUrl.length / 1024),
        };
      }
    }
  }

  throw new Error('이미지를 700KB 이하로 압축하지 못했습니다. 다른 사진을 선택해 주세요.');
}

const MAX_AVATAR_DATA_URL_BYTES = 80 * 1024; // 80KB compact avatar stored in Firestore

export async function compressAvatarUnder80KB(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('사진 파일(PNG, JPG, WebP)만 선택할 수 있습니다.');
  }

  const img = await loadImageFromFile(file);
  const dimensionSteps = [256, 200, 160, 128];
  const qualitySteps = [0.85, 0.72, 0.58, 0.45];

  for (const dim of dimensionSteps) {
    for (const q of qualitySteps) {
      const dataUrl = renderScaledDataUrl(img, dim, 'image/jpeg', q);
      if (dataUrl.length <= MAX_AVATAR_DATA_URL_BYTES) {
        return dataUrl;
      }
    }
  }

  throw new Error('프로필 이미지를 80KB 이하로 줄이지 못했습니다. 다른 사진을 선택해 주세요.');
}
