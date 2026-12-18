function jpegInformation(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let width = 0
  let height = 0
  let orientation = 1
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error('The JPG header is damaged.')
    const marker = bytes[offset + 1]
    if (marker === 0xda || marker === 0xd9) break
    const length = view.getUint16(offset + 2)
    const end = offset + 2 + length
    if (length < 2 || end > bytes.length) throw new Error('The JPG header is incomplete.')
    if (
      [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
        marker,
      ) &&
      length >= 8
    ) {
      height = view.getUint16(offset + 5)
      width = view.getUint16(offset + 7)
    }
    if (
      marker === 0xe1 &&
      length >= 16 &&
      new TextDecoder().decode(bytes.subarray(offset + 4, offset + 10)) === 'Exif\0\0'
    ) {
      const tiff = offset + 10
      const little = view.getUint16(tiff) === 0x4949
      const byteOrder = view.getUint16(tiff)
      if ((little || byteOrder === 0x4d4d) && view.getUint16(tiff + 2, little) === 42) {
        const directory = tiff + view.getUint32(tiff + 4, little)
        if (directory >= tiff + 8 && directory + 2 <= end) {
          const count = view.getUint16(directory, little)
          for (let index = 0; index < count; index++) {
            const entry = directory + 2 + index * 12
            if (entry + 12 > end) break
            if (
              view.getUint16(entry, little) === 0x112 &&
              view.getUint16(entry + 2, little) === 3 &&
              view.getUint32(entry + 4, little) === 1
            ) {
              const value = view.getUint16(entry + 8, little)
              if (value >= 1 && value <= 8) orientation = value
            }
          }
        }
      }
    }
    offset = end
  }
  return { width, height, orientation }
}

export async function readImage(bytes: Uint8Array, format: 'png' | 'jpeg') {
  const information =
    format === 'jpeg'
      ? jpegInformation(bytes)
      : {
          width: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(16),
          height: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(20),
          orientation: 1,
        }
  const { width, height } = information
  if (width < 1 || height < 1 || width > 16000 || height > 16000 || width * height > 16_000_000) {
    throw new Error('Images must be at most 16 megapixels and 16,000 pixels on either side.')
  }
  const bitmap = await createImageBitmap(
    new Blob([Uint8Array.from(bytes)], { type: `image/${format}` }),
    { imageOrientation: 'from-image' },
  )
  try {
    if (information.orientation === 1) return { bytes, width, height, format }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('This browser could not prepare the image.')
    context.drawImage(bitmap, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((result) => {
        if (result) resolve(result)
        else reject(new Error('This image could not be oriented.'))
      }, 'image/png'),
    )
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: bitmap.width,
      height: bitmap.height,
      format: 'png' as const,
    }
  } finally {
    bitmap.close()
  }
}
