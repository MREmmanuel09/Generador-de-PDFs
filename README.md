# Generador de CV ATS Pro v2.0.0

Aplicación web completa (Backend + Frontend) que permite adaptar currículums a ofertas de empleo usando IA (Gemini, OpenAI, DeepSeek) siguiendo el modelo **BYOK (Bring Your Own Key)**. Incluye medidas de seguridad, optimización automática para una sola página y procesamiento de archivos (PDF/Imágenes).

## Funcionalidades Importantes (Versión 2.0)

*   **Seguridad Reforzada:** Implementado **Rate Limiting** para prevenir ataques de Denegación de Servicio (DoS) en el endpoint API, protegiendo tu cuenta y minimizando costes.
*   **Prompt Dinámico Mejorado:** El usuario puede ingresar instrucciones adicionales (`customPrompt`) para guiar a la IA sobre el tono o enfoque del CV y la estructura del CV.
*   **Previsualización PDF:** Se ha añadido un paso intermedio que permite al usuario revisar y descargar una previsualización del PDF en formato json  antes de considerar el trabajo terminado.
*   **Robustez en la Limpieza:** La lógica de generación de PDF ahora es mucho más inteligente, garantizando que los campos (experiencia, logros) se limiten automáticamente a 1-2 páginas A4 sin perder información crítica.

## Características

- **Modelo BYOK**: No almacena API Keys. El usuario ingresa su clave temporalmente en el frontend.
- **Sin persistencia**: No utiliza bases de datos ni localStorage.
- **Protección Anti-DoS**: Limitación de peticiones por IP (Rate Limiting).
- **Procesamiento de archivos avanzado**: Extrae texto de PDFs y OCR de imágenes, con manejo de fallos en la extracción.
- **Optimización ATS:** Genera CVs optimizados para sistemas de seguimiento de candidatos.
- **Generación de PDF profesional**: Produce un PDF listo para descargar con formato limpio y estructurado.
- **PDF de una sola página**: Genera CVs concisos que caben en una sola página, optimizados para revisión rápida.
- **Interfaz profesional**: Diseño limpio y responsive.

## Tecnologías

### Backend (Node.js + Express)
- **Express**: Framework web.
- **Multer**: Manejo de archivos en memoria.
- **pdf-parse**: Extracción de texto de PDFs.
- **Tesseract.js**: OCR para extraer texto de imágenes.
- **express-rate-limit**: Middleware de seguridad anti-DoS.
- **CORS**: Middleware de seguridad.

### Frontend (HTML5/CSS3/JavaScript)
- **PDFMake**: Generación de PDFs en el cliente.
- **Fetch API**: Comunicación con el backend.
- **CSS Grid/Flexbox**: Diseño responsive.
- **Lógica avanzada**: Gestión de estados y preprocesamiento de datos para la vista previa del PDF.

## Estructura del Proyecto

```
cv-ats-pro/
├── package.json
├── server.js
├── .gitignore
├── README.md
├── public/
│   └── index.html
```

## Instalación y Ejecución

### 1. Clonar/Descargar el proyecto

```bash
git clone <repo-url>
cd cv-ats-pro
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Ejecutar el servidor

```bash
npm start
```

Para desarrollo con recarga automática:

```bash
npm run dev
```

### 4. Acceder a la aplicación

Abre tu navegador y ve a `http://localhost:3000`

## Uso

1. **Selecciona un proveedor de IA**: Gemini (gratis/rápido), OpenAI (requiere saldo) o DeepSeek (económico/preciso).
2. **Ingresa tu API Key temporal**: La clave no se almacena en ningún lado.
3. **Proporciona tu CV**:
   - Pega tu CV en texto, **o**
   - Sube un archivo PDF (se extraerá el texto automáticamente).
4. **Proporciona la oferta de trabajo**:
   - Pega el texto de la oferta, **o**
   - Sube una captura de pantalla (imagen) de la oferta (se usará OCR).
5. **(Opcional) Instrucciones adicionales**: Ingresa indicaciones para guiar a la IA.
6. **Haz clic en "Generar JSON Optimizado"**: La IA adaptará tu CV a la oferta y mostrará el resultado en formato JSON editable.
7. **Revisa el JSON generado** y haz clic en "Descargar CV en PDF" para obtener tu currículum optimizado en una sola página.

## Endpoints del API

- `POST /api/generate-cv`: Recibe FormData con:
  - `provider` (gemini/openai/deepseek)
  - `apiKey` (clave temporal)
  - `baseCv` (texto opcional)
  - `jobDesc` (texto opcional)
  - `customPrompt` (texto opcional)
  - `cvFile` (archivo PDF opcional)
  - `jobImage` (archivo de imagen opcional)

- `GET /api/health`: Verifica que el servidor esté funcionando.

## 🛡️ Notas de Seguridad y Robustez

*   **Rate Limiting:** Se ha implementado un límite de peticiones por IP para proteger la estabilidad del servicio contra ataques DoS. (Limit: 5 peticiones / 15 minutos).
*   **BYOK (Bring Your Own Key)**: La aplicación sigue sin almacenar las claves API.
*   **Manejo de Errores:** Los mensajes de error devueltos al usuario son genéricos y no exponen detalles técnicos internos del servidor, lo cual es una práctica crítica de seguridad.
*   **Validación de Archivos:** Se limitan tipos y tamaños de archivos, y se sanitizan las entradas de texto.
*   **CORS configurado:** Solo permite peticiones desde el mismo origen (frontend) en producción.

## Requisitos

- Node.js 18 o superior (incluye fetch nativo)
- Conexión a Internet para acceder a las APIs de IA

## Limitaciones

- **Tesseract.js en Node**: La primera ejecución puede ser lenta mientras descarga los datos de idioma (español+inglés).
- **Límites de las APIs de IA**: Respeta los límites de tasa y costos de cada proveedor.
- **Tamaño de archivos**: Los archivos muy grandes pueden afectar el rendimiento (límite 10MB).
- **PDF con imágenes escaneadas**: La extracción de texto de PDFs que solo contienen imágenes (escaneados) no funcionará; se requiere PDF con texto real.

## Solución de Problemas

### "Error al extraer texto del PDF"
- Asegúrate de que el PDF contenga texto (no sea solo imágenes escaneadas).

### "Error en la API de IA"
- Verifica que tu API Key sea válida y tenga saldo suficiente.
- Revisa los límites de tasa (especialmente con Gemini gratis).
- Comprueba tu conexión a Internet.

### "El servidor no responde"
- Verifica que el puerto 3000 no esté en uso.
- Revisa los logs del servidor para errores.

### "Límite de uso excedido"
- Espera 15 minutos o utiliza una IP diferente (el rate limiting está configurado para evitar abusos).

## Licencia

MIT

