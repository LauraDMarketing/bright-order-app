const express = require('express');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');
const multer = require('multer'); 
const ejs = require('ejs');     

const app = express();
const port = 3000;

// Configuración de Multer para guardar archivos temporalmente
const upload = multer({ dest: path.join(__dirname, 'uploads/') });

// Middleware para servir el formulario HTML desde la carpeta 'public'
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'html'); 

/**
 * Función para generar la plantilla HTML con los datos del formulario.
 * Ahora solo recibe formData, ya que no necesitamos la ruta raíz para el logo.
 */
function createPdfHtml(formData) { 
    const templatePath = path.join(__dirname, 'views', 'pdfTemplate.html');
    
    if (!fs.existsSync(templatePath)) {
        throw new Error(`PDF Template file not found: La ruta buscada es ${templatePath}`);
    }
    
    const templateContent = fs.readFileSync(templatePath, 'utf8');

    // 1. Preparar los datos de los artículos
    function generateItemRows(items) {
        if (!items) return '<tr><td colspan="10">No hay artículos en el pedido.</td></tr>'; 
        
        const itemsArray = Object.values(items);
        let rows = '';
        itemsArray.forEach((item, index) => {
            // Incrustar la imagen Base64 (las fotos de los artículos SÍ permanecen)
            const imageHtml = item.fotografiaBase64 ? 
                `<img src="${item.fotografiaBase64}" style="width: 100px; height: auto;">` 
                : (item.fotografia || 'N/A');
            
            rows += `
                <tr>
                    <td>${index + 1}</td>
                    <td>${item.posotita || 'N/A'}</td>
                    <td>${item.onoma || 'N/A'}</td>
                    <td>${item.diastaseis || 'N/A'}</td>
                    <td>${item.cct || 'N/A'}</td>
                    <td>${item.cri || 'N/A'}</td>
                    <td>${item.watt || 'N/A'}</td>
                    <td>${item.driver || 'N/A'}</td>
                    <td>${item.sxolia_aksesouar || ''}</td>
                    <td>${imageHtml}</td> 
                </tr>
            `;
        });
        return rows;
    }

    // 2. Definir los datos para la plantilla
    const data = {
        // [ELIMINADO]: El campo 'baseDir' ha sido eliminado.
        
        companyName: formData.companyName || 'N/A',
        profession: formData.profession || 'N/A',
        address: formData.address || 'N/A',
        city: formData.city || 'N/A',
        zipCode: formData.zipCode || 'N/A',
        vatNumber: formData.vatNumber || 'N/A',
        taxOffice: formData.taxOffice || 'N/A',
        phone: formData.phone || 'N/A',
        mobile: formData.mobile || 'N/A',
        fax: formData.fax || 'N/A',
        email: formData.email || 'N/A',
        delivery: formData.delivery || 'N/A',
        agency: formData.agency || 'N/A',
        responsible: formData.responsible || 'N/A',
        
        itemRows: generateItemRows(formData.item)
    };
    
    let template = templateContent;
    
    // Reemplazo de datos del cliente y filas de artículos
    for (const key in data) {
        if (typeof data[key] === 'string') {
            template = template.replace(new RegExp(`{{${key}}}`, 'g'), data[key]);
        }
    }

    return template;
}

// Ruta POST que maneja el envío del formulario /generate-quote
app.post('/generate-quote', upload.any(), async (req, res) => {
    
    const formData = req.body;
    const uploadedFiles = req.files || [];
    
    console.log('[INFO] Archivos recibidos:', uploadedFiles.length);

    // Mapear los nombres de archivo y convertir a Base64
    uploadedFiles.forEach(file => {
        const match = file.fieldname.match(/item\[(\d+)\]\[fotografia\]/);
        if (match) {
            const itemIndex = match[1];
            
            if (formData.item && formData.item[itemIndex]) {
                try {
                    const filePath = path.join(__dirname, 'uploads', file.filename);
                    const imageBuffer = fs.readFileSync(filePath); 
                    
                    const base64Image = `data:${file.mimetype};base64,${imageBuffer.toString('base64')}`;
                    
                    formData.item[itemIndex].fotografia = file.originalname; 
                    formData.item[itemIndex].fotografiaBase64 = base64Image; 
                    
                } catch (err) {
                    console.error('Error al leer el archivo para Base64:', err);
                    formData.item[itemIndex].fotografia = 'ERROR AL CARGAR IMAGEN';
                }
            }
        }
    });

    let browser;
    let pdfBuffer;
    try {
        // [MODIFICADO]: Llamamos a la función sin el argumento __dirname
        const htmlContent = createPdfHtml(formData); 
        
        // Ejecución de Puppeteer
        browser = await puppeteer.launch({ headless: true });
        const page = await browser.newPage();
        
        await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
        
        pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '20mm', right: '10mm', bottom: '20mm', left: '10mm' }
        });
        
        await browser.close();

        // Envío del PDF
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="Bright_Order.pdf"');
        res.send(pdfBuffer);

    } catch (error) {
        console.error('Error al generar el PDF:', error);
        if (browser) await browser.close();
        res.status(500).send('Error al generar el PDF, verifique la terminal.');
    } finally {
        // LIMPIEZA: Eliminar los archivos temporales
        uploadedFiles.forEach(file => {
            const filePath = path.join(__dirname, 'uploads', file.filename);
            fs.unlink(filePath, (err) => {
                if (err) console.error('Error al eliminar archivo temporal:', filePath, err);
            });
        });
    }
});

// Ruta raíz que sirve el formulario principal (public/index.html)
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Iniciar el servidor
app.listen(port, () => {
    console.log(`✅ Servidor Express iniciado y listo.`);
    console.log(`🚀 Abre tu formulario en: http://localhost:${port}`);
});