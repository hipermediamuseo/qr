# QR Studio — QR dinámicos en GitHub Pages

QR que **no caducan**, **no tienen límite de escaneos** y cuyo **contenido puedes cambiar sin reimprimirlos**.
Todo es gratis: el sitio vive en GitHub Pages y el QR se genera en tu navegador.

## Cómo funciona

```
QR impreso ──► https://TUUSUARIO.github.io/qr/?id=menu   (esta dirección nunca cambia)
                         │
                         ▼
               index.html lee links.json
                         │
       ┌─────────────────┼──────────────────┐
   Enlace: redirige   Página: muestra     Archivo: abre
   a la URL           texto, imágenes     el PDF/archivo
                      y botones
```

Desde el panel (`admin.html`) editas `links.json` en GitHub. El QR sigue igual y lleva al contenido nuevo.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Página a la que apuntan los QR (redirige o muestra el contenido) |
| `admin.html`, `admin.js`, `admin.css` | Panel para crear, diseñar y editar los QR |
| `links.json` | Contenido de cada QR (lo lee `index.html`) |
| `designs.json` | Diseño de cada QR (colores, formas, logo) |
| `media/` | Imágenes y archivos que subes desde el panel |

## Instalación (una sola vez)

1. **Crea un repositorio público** en GitHub, por ejemplo `qr`.
2. **Sube estos archivos** a la raíz del repositorio: `index.html`, `admin.html`, `admin.js`, `admin.css`, `links.json`, `designs.json` y la carpeta `media/`.
   No hace falta subir la carpeta `.claude`.
3. **Activa GitHub Pages:** Settings → Pages → *Deploy from a branch* → rama `main`, carpeta `/ (root)` → Save.
   En 1–2 minutos el sitio estará en `https://TUUSUARIO.github.io/qr/`.
4. **Crea un token:** GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → *Generate new token*.
   - Repository access: **Only select repositories** → elige `qr`.
   - Permissions → Repository permissions → **Contents: Read and write**.
   - Elige la fecha de caducidad que prefieras. Si el token caduca, solo deja de funcionar el panel: los QR siguen funcionando. Creas otro y lo pegas en Ajustes.
5. Abre `https://TUUSUARIO.github.io/qr/admin.html` → **⚙ Ajustes** → escribe usuario, repositorio, rama (`main`) y token → **Guardar y conectar**.

El token se guarda solo en ese navegador. En otro equipo tendrás que pegarlo otra vez.

## Uso

- **+ Nuevo QR** → nombre, ID (va dentro del QR, elígelo bien porque no se cambia) y tipo:
  - **Enlace:** redirige a cualquier URL.
  - **Página:** título, texto, galería de imágenes y botones (web, `tel:`, `mailto:`, WhatsApp…).
  - **Archivo:** sube un PDF u otro archivo (máx. 25 MB) y el QR lo abre.
- **Diseño:** plantillas, forma de los módulos, colores sólidos o degradados, esquinas, fondo o transparencia, QR circular y **logo**.
  El panel comprueba en vivo que el QR **se pueda leer** y avisa si hay poco contraste.
- **Descargar:** PNG, SVG (vectorial, ideal para imprenta) o JPG, hasta 4096 px.
- **Guardar** sube los cambios a GitHub. El QR impreso muestra lo nuevo en ~1 minuto.
- **Activo:** desmárcalo para pausar un QR sin borrarlo.
- **Ajustes → Descargar respaldo:** guarda una copia de todos tus QR y diseños en un JSON.

## Consejos para que siempre se lean

- Módulos oscuros sobre fondo claro. El QR invertido (claro sobre oscuro) falla en algunos lectores.
- Logo como máximo al ~35 % del tamaño. Con logo se usa automáticamente la corrección de errores máxima.
- Deja margen blanco alrededor al imprimir. Mínimo recomendado: 2 × 2 cm.
- Prueba siempre con 2 o 3 móviles antes de imprimir en grande.

## Modo local

Sin conexión a GitHub, el panel guarda en el navegador. Sirve para probar diseños, pero esos QR solo funcionan en ese equipo.
Al conectar GitHub, el panel ofrece subirlos.

## Dominio propio (opcional)

Si configuras un dominio en GitHub Pages (p. ej. `qr.midominio.com`), escríbelo en **Ajustes → Dominio propio** **antes** de imprimir QR.
Los QR ya impresos con la dirección `github.io` siguen funcionando mientras no borres el repositorio.
