const express = require('express');
const cors = require('cors');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { createWorker } = require('tesseract.js');
const fs = require('fs').promises;
const path = require('path');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================================
// CONFIGURACIÓN DE SEGURIDAD
// ============================================================================

// 1. RATE LIMITING - Protección Anti-DoS
// Limita a 5 peticiones por IP cada 15 minutos para el endpoint de generación
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // Límite de 5 peticiones por IP
  message: {
    error: 'Límite de uso excedido',
        details: 'Demasiadas peticiones desde esta IP. Por favor, espera 15 minutos.'
    },
    standardHeaders: true, // Devuelve información de rate limit en headers
    legacyHeaders: false, // Desactiva headers obsoletos
    skipSuccessfulRequests: false, // Cuenta todas las peticiones exitosas
    skipFailedRequests: false, // Cuenta todas las peticiones fallidas
  keyGenerator: (req) => {
        // Usa IP del cliente como clave para rate limiting
    return req.ip || req.connection.remoteAddress;
  }
});

// 2. CONFIGURACIÓN CORS SEGURA
// Permite solo el origen del frontend (en desarrollo permite todos)
const corsOptions = {
    origin: process.env.NODE_ENV === 'production'
        ? ['https://tudominio.com'] // Cambiar en producción
        : '*', // En desarrollo permite cualquier origen
    optionsSuccessStatus: 200
    };

app.use(cors(corsOptions));

// 3. MIDDLEWARE DE SEGURIDAD BÁSICA
// Limita el tamaño del body a 10MB
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Servir archivos estáticos desde la carpeta 'public'
app.use(express.static('public'));
// ============================================================================
// CONFIGURACIÓN DE MULTER (MANEJO DE ARCHIVOS)
// ============================================================================

// Configurar multer para almacenamiento en memoria (sin guardar en disco)
const storage = multer.memoryStorage();
const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // Límite de 10MB por archivo
        files: 2 // Máximo 2 archivos (CV + oferta)
                    },
    fileFilter: (req, file, cb) => {
        // Validar tipos de archivo permitidos
        const allowedMimes = {
            'cvFile': ['application/pdf'],
            'jobImage': ['image/jpeg', 'image/png', 'image/webp']
        };

        const fieldName = file.fieldname;
        const mimeType = file.mimetype;

        if (allowedMimes[fieldName] && allowedMimes[fieldName].includes(mimeType)) {
            cb(null, true);
        } else {
            cb(new Error(`Tipo de archivo no permitido para ${fieldName}. Tipos permitidos: ${allowedMimes[fieldName].join(', ')}`));
        }
  }
});

// Variable global para cache del worker de Tesseract
let tesseractWorker = null;
// ============================================================================
// FUNCIONES AUXILIARES
// ============================================================================

/**
 * Inicializar worker de Tesseract una vez (lazy loading)
 * @returns {Promise<Object>} Worker de Tesseract inicializado
 */
async function getTesseractWorker() {
    if (!tesseractWorker) {
        try {
            console.log('[INFO] Inicializando Tesseract worker (primera vez puede tardar en descargar datos)...');
            tesseractWorker = await createWorker('spa+eng', 1, {
                logger: (m) => console.log(`[Tesseract] ${m.status}`),
                cachePath: './tesseract-cache', // Cache de datos de idioma
            });
            console.log('[INFO] Tesseract worker listo');
        } catch (error) {
            console.error('[ERROR] Error inicializando Tesseract:', error.message);
            throw new Error('No se pudo inicializar el motor OCR. Verifica tu conexión a Internet.');
        }
    }
    return tesseractWorker;
}

/**
 * Extraer texto de un PDF (buffer)
 * @param {Buffer} pdfBuffer - Buffer del archivo PDF
 * @returns {Promise<string>} Texto extraído del PDF
 */
async function extractTextFromPDF(pdfBuffer) {
    try {
        const data = await pdfParse(pdfBuffer);
        return data.text;
    } catch (error) {
        console.error('[ERROR] Error extrayendo texto del PDF:', error.message);
        throw new Error('No se pudo extraer texto del PDF. Asegúrate de que el PDF contenga texto (no solo imágenes escaneadas).');
    }
}

/**
 * Extraer texto de una imagen (buffer)
 * @param {Buffer} imageBuffer - Buffer de la imagen
 * @returns {Promise<string>} Texto extraído de la imagen
 */
async function extractTextFromImage(imageBuffer) {
    try {
        const worker = await getTesseractWorker();
        const { data: { text } } = await worker.recognize(imageBuffer);
        return text;
    } catch (error) {
        console.error('[ERROR] Error extrayendo texto de imagen:', error.message);
        throw new Error('No se pudo extraer texto de la imagen. Asegúrate de que la imagen sea legible y tenga buen contraste.');
    }
}

/**
 * Sanitizar y validar entrada de texto
 * @param {string} text - Texto a sanitizar
 * @returns {string} Texto sanitizado
 */
function sanitizeText(text) {
    if (!text) return '';

    // Eliminar caracteres peligrosos y limitar longitud
    return text
        .substring(0, 10000) // Limitar a 10,000 caracteres
        .replace(/[<>]/g, '') // Eliminar tags HTML
        .trim();
}

/**
 * Construir prompt para la IA con validaciones
 * @param {string} cvText - Texto del CV
 * @param {string} jobText - Texto de la oferta
 * @param {string} customPrompt - Instrucciones adicionales del usuario
 * @returns {string} Prompt estructurado para la IA
 */
function buildIAPrompt(cvText, jobText, customPrompt = '') {
    const sanitizedCv = sanitizeText(cvText);
    const sanitizedJob = sanitizeText(jobText);
    const sanitizedCustom = sanitizeText(customPrompt);

    let prompt = `
Eres un experto en Recursos Humanos y optimización de currículums para sistemas ATS.
Tengo un CV base y la descripción de una oferta de trabajo.
Adapta mi CV para que encaje perfectamente con la oferta, destacando las habilidades relevantes y mejorando la redacción sin inventar experiencia falsa.

**IMPORTANTE: El CV debe caber en UNA SOLA PÁGINA PDF.** Para lograrlo, sigue estas reglas de concisión:
1. RESUMEN: Máximo 3 líneas (150 palabras). Sé directo y enfocado.
2. EXPERIENCIA: Máximo 2 puestos laborales. Cada puesto incluye:
   - Empresa, puesto, fechas (ej: "2020-2023")
   - Máximo 3 logros breves y cuantificables (1 línea cada uno)
3. HABILIDADES: Máximo 4 habilidades clave relevantes para la oferta.
4. EDUCACIÓN: Máximo 1 título académico (el más relevante).
5. IDIOMAS: Máximo 2 idiomas con nivel.

${sanitizedCustom ? `**INSTRUCCIONES ADICIONALES DEL USUARIO:**\n${sanitizedCustom}\n\n` : ''}

CV Base:
"""${sanitizedCv}"""

Oferta de Trabajo:
"""${sanitizedJob}"""

REGLA ESTRICTA DE FORMATO: Tu respuesta DEBE ser ÚNICAMENTE un objeto JSON válido. No incluyas explicaciones, ni saludos, ni formato markdown (\`\`\`json). Usa exactamente esta estructura (puedes incluir 1 o 2 experiencias, 1-4 habilidades, 1 educación):
{
  "nombre": "Nombre Completo",
  "titulo": "Título profesional adaptado al puesto",
  "ubicacion": "Ciudad, País",
  "contacto": "email | teléfono | enlaces",
  "resumen": "Resumen profesional conciso (máx 150 palabras)",
  "experiencia": [
    {
      "empresa": "",
      "puesto": "",
      "fechas": "",
      "logros": ["Logro cuantificable 1", "Logro 2"]
    }
  ],
  "habilidades": ["Habilidad 1", "Habilidad 2"],
  "educacion": [
    {
      "institucion": "",
      "titulo": "",
      "fechas": "",
      "detalles": ""
    }
  ],
  "idiomas": "Idioma 1 (Nivel), Idioma 2 (Nivel)"
}`;

    return prompt;
}
// ============================================================================
// ============================================================================

/**
 * Endpoint principal de generación de CV con Rate Limiting
 * POST /api/generate-cv
 */
app.post('/api/generate-cv', apiLimiter, upload.fields([
    { name: 'cvFile', maxCount: 1 },
    { name: 'jobImage', maxCount: 1 }
]), async (req, res) => {
    console.log('[INFO] Solicitud recibida en /api/generate-cv desde IP:', req.ip);

    try {
        const { provider, apiKey, baseCv: baseCvText, jobDesc: jobDescText, customPrompt } = req.body;
        const cvFile = req.files?.cvFile?.[0];
        const jobImage = req.files?.jobImage?.[0];

        // Validaciones básicas
        if (!provider || !apiKey) {
            return res.status(400).json({
                error: 'Faltan campos obligatorios',
                details: 'Se requieren provider y apiKey'
            });
        }

        if (!baseCvText && !cvFile) {
            return res.status(400).json({
                error: 'CV no proporcionado',
                details: 'Se necesita al menos un CV en texto o un archivo PDF'
            });
        }

        if (!jobDescText && !jobImage) {
            return res.status(400).json({
                error: 'Oferta no proporcionada',
                details: 'Se necesita al menos una oferta en texto o una imagen'
            });
        }

        let finalCvText = baseCvText || '';
        let finalJobText = jobDescText || '';

        // Procesar archivo de CV (PDF)
        if (cvFile) {
            console.log('[INFO] Extrayendo texto del PDF...');
            try {
                const pdfText = await extractTextFromPDF(cvFile.buffer);
                finalCvText += (finalCvText ? '\n\n' : '') + '--- Texto extraído del PDF ---\n' + pdfText;
            } catch (error) {
                console.error('[ERROR] Fallo en extracción de PDF:', error.message);
                throw new Error('Fallo en la extracción del PDF: ' + error.message);
            }
        }

        // Procesar imagen de oferta
        if (jobImage) {
            console.log('[INFO] Extrayendo texto de imagen...');
            try {
                const imageText = await extractTextFromImage(jobImage.buffer);
                finalJobText += (finalJobText ? '\n\n' : '') + '--- Texto extraído de imagen ---\n' + imageText;
            } catch (error) {
                console.error('[ERROR] Fallo en OCR de imagen:', error.message);
                throw new Error('Fallo en el reconocimiento óptico de caracteres (OCR): ' + error.message);
            }
        }

        // Validar que haya texto después del procesamiento
        if (!finalCvText.trim() && !finalJobText.trim()) {
            throw new Error('No se pudo extraer texto de los archivos proporcionados.');
        }

        // Construir prompt para la IA
        const prompt = buildIAPrompt(finalCvText, finalJobText, customPrompt);
        console.log(`[INFO] Enviando solicitud a ${provider}...`);

        let aiResponse;

        try {
            if (provider === 'gemini') {
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    console.error(`[ERROR] Gemini API error ${response.status}:`, errorText);
                    throw new Error(`Error en la API de Gemini (${response.status}). Verifica tu clave y saldo.`);
                }

                const data = await response.json();
                aiResponse = data.candidates[0].content.parts[0].text;

            } else if (provider === 'openai') {
                const response = await fetch('https://api.openai.com/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`
                    },
                    body: JSON.stringify({
                        model: 'gpt-3.5-turbo',
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0.2
                    })
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    console.error(`[ERROR] OpenAI API error ${response.status}:`, errorText);
                    throw new Error(`Error en la API de OpenAI (${response.status}). Verifica tu clave y saldo.`);
                }

                const data = await response.json();
                aiResponse = data.choices[0].message.content;

            } else if (provider === 'deepseek') {
                const response = await fetch('https://api.deepseek.com/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`
                    },
                    body: JSON.stringify({
                        model: 'deepseek-chat',
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0.2
                    })
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    console.error(`[ERROR] DeepSeek API error ${response.status}:`, errorText);
                    throw new Error(`Error en la API de DeepSeek (${response.status}). Verifica tu clave y saldo.`);
                }

                const data = await response.json();
                aiResponse = data.choices[0].message.content;

            } else {
                return res.status(400).json({
                    error: 'Proveedor no soportado',
                    details: 'Los proveedores válidos son: gemini, openai, deepseek'
                });
            }
        } catch (error) {
            console.error(`[ERROR] Error en API de ${provider}:`, error.message);
            // Diferenciar entre errores de red y errores de API
            if (error.message.includes('fetch failed') || error.message.includes('NetworkError')) {
                throw new Error('Error de conexión con la API de IA. Verifica tu conexión a Internet.');
            }
            throw new Error(`Error en la API de IA: ${error.message}`);
        }

        // Limpiar respuesta (eliminar markdown code blocks)
        aiResponse = aiResponse.replace(/```json/gi, '').replace(/```/g, '').trim();

        // Validar que sea JSON válido
        try {
            JSON.parse(aiResponse);
        } catch (parseError) {
            console.error('[ERROR] Respuesta de IA no es JSON válido:', parseError.message);
            throw new Error('La IA no devolvió un JSON válido. Intenta nuevamente.');
        }

        // Retornar el JSON generado
        console.log('[INFO] CV generado exitosamente');
        res.json({
            success: true,
            cvJson: aiResponse,
            message: 'CV optimizado generado exitosamente'
        });

    } catch (error) {
        console.error('[ERROR] Error en /api/generate-cv:', error.message);

        // Mensajes de error seguros (no exponer detalles internos)
        const safeError = error.message.includes('API Error')
            ? 'Error en la API de IA. Verifica tu clave y saldo.'
            : error.message.includes('Fallo en')
                ? error.message
                : 'Error interno del servidor. Por favor, intenta nuevamente.';

        res.status(500).json({
            error: safeError,
            details: process.env.NODE_ENV === 'development' ? error.toString() : undefined
        });
    }
});

/**
 * Endpoint de salud del sistema
 * GET /api/health
 */
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        message: 'Servidor de CV ATS Pro funcionando',
        version: '2.0.0',
        timestamp: new Date().toISOString()
    });
});

// ============================================================================
// MANEJO DE ERRORES GLOBAL
// ============================================================================

// Middleware para manejar errores 404
app.use((req, res, next) => {
    res.status(404).json({
        error: 'Endpoint no encontrado',
        path: req.path,
        method: req.method
    });
});

// Middleware para manejo de errores global
app.use((error, req, res, next) => {
    console.error('[GLOBAL ERROR] Error no manejado:', error.stack);

    res.status(500).json({
        error: 'Error interno del servidor',
        details: process.env.NODE_ENV === 'development' ? error.toString() : undefined
    });
});


// ============================================================================
// INICIALIZACIÓN DEL SERVIDOR
// ============================================================================

const server = app.listen(PORT, () => {
    console.log(`✅ Servidor CV ATS Pro v2.0.0 escuchando en http://localhost:${PORT}`);
    console.log(`📊 Endpoints disponibles:`);
    console.log(`   • POST /api/generate-cv (con rate limiting)`);
    console.log(`   • GET  /api/health`);
    console.log(`   • GET  /api/rate-limit-status`);
    console.log(`🛡️  Rate Limiting activado: 5 peticiones/15min por IP`);
});

// ============================================================================
// MANEJO DE CIERRE LIMPIO
// ============================================================================

async function gracefulShutdown() {
    console.log('\n[INFO] Iniciando cierre limpio del servidor...');

    // Cerrar Tesseract worker si existe
    if (tesseractWorker) {
        await tesseractWorker.terminate();
        console.log('[INFO] Tesseract worker terminado.');
    }

    // Cerrar el servidor
    server.close(() => {
        console.log('✅ Servidor cerrado.');
    });
};

// Ejecutar la función de cierre al recibir señales de terminación
process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

