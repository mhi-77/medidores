const LADO = 1280
const ALCANZA = 500 * 1024

// Achica la foto para que se envíe rápido con poca señal. Si el celular no puede
// (por ejemplo, por falta de memoria), se usa la original: nunca se pierde la foto.
export async function prepararFoto(archivo) {
  let foto = archivo
  if (archivo.size > ALCANZA) {
    try {
      foto = await achicar(archivo)
    } catch (error) {
      console.warn('No se pudo achicar la foto, se usa la original', error)
    }
  }
  return {
    id: crypto.randomUUID(),
    tipo: foto.type || 'image/jpeg',
    datos: await foto.arrayBuffer(),
  }
}

async function achicar(archivo) {
  const imagen = await createImageBitmap(archivo, { resizeWidth: LADO, resizeQuality: 'medium' })
  const canvas = document.createElement('canvas')
  try {
    canvas.width = imagen.width
    canvas.height = imagen.height
    canvas.getContext('2d').drawImage(imagen, 0, 0)
    const blob = await new Promise((listo) => canvas.toBlob(listo, 'image/jpeg', 0.75))
    if (!blob) throw new Error('El navegador no generó la imagen')
    return blob.size < archivo.size ? blob : archivo
  } finally {
    // Devuelve la memoria ya mismo, sin esperar al recolector de basura.
    imagen.close()
    canvas.width = canvas.height = 0
  }
}
