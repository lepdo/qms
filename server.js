const express = require('express');
const admin = require('firebase-admin');
const { Storage } = require('@google-cloud/storage');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const sharp = require('sharp');
require('dotenv').config();

// Initialize Express
const app = express();
const PORT = process.env.PORT || 3000;


app.use(cors({
    origin: '*', // Allow all origins
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'HEAD'], // Allow all common HTTP methods
    allowedHeaders: ['*'], // Allow all headers
    credentials: false // No credentials required
}));

// Construct service account credentials from environment variables
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

// Initialize Firebase Admin
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: 'lepdo-793ba.firebasestorage.app'
});

const db = admin.firestore();

// Initialize Cloud Storage
const storage = new Storage({
    credentials: serviceAccount,
    projectId: serviceAccount.project_id
});
const bucket = storage.bucket('lepdo-793ba.firebasestorage.app');

// Configure Multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Valid shapes for diamonds
const VALID_SHAPES = ['ROUND', 'OVAL', 'PEAR', 'EMERALD', 'PRINCESS', 'CUSHION', 'ASSCHER'];

// Helper function to estimate document size (in bytes)
function getDocumentSize(doc) {
    return Buffer.byteLength(JSON.stringify(doc), 'utf8');
}

// Helper function to sanitize data
function sanitizeData(obj) {
    if (obj === null || obj === undefined) return null;
    if (Array.isArray(obj)) return obj.map(item => sanitizeData(item));
    if (typeof obj !== 'object' || obj instanceof Date) return obj;
    
    const result = {};
    for (const [key, value] of Object.entries(obj)) {
        if (value === undefined || value === null) {
            result[key] = null;
        } else if (typeof value === 'object' && !(value instanceof Date)) {
            result[key] = sanitizeData(value);
        } else if (typeof value !== 'function' && !Number.isNaN(value)) {
            result[key] = value;
        } else {
            console.warn(`Removing invalid value for key ${key}: ${value}`);
        }
    }
    return result;
}

// Helper function to get the next sequential ID
async function getNextId(counterName) {
    const counterRef = db.collection('counters').doc(counterName);
    return db.runTransaction(async (transaction) => {
        const counterDoc = await transaction.get(counterRef);
        let nextId = 1;
        if (counterDoc.exists) {
            nextId = counterDoc.data().currentId + 1;
        }
        transaction.set(counterRef, { currentId: nextId }, { merge: true });
        return nextId;
    });
}

// Updated endpoint to handle image uploads to Firebase Storage with compression
app.post('/api/upload-image', upload.array('images'), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: { message: 'No images provided' } });
        }

        const uploadPromises = req.files.map(async (file) => {
            const fileName = `${Date.now()}_${file.originalname.replace(/\s+/g, '_')}`;
            const filePath = `images/${fileName}`; // Store images in an 'images' folder

            // Compress image using sharp
            let compressedBuffer;
            try {
                compressedBuffer = await sharp(file.buffer)
                    .resize({ width: 1024, withoutEnlargement: true }) // Resize to max 1024px width, don't enlarge
                    .jpeg({ quality: 80 }) // Convert to JPEG with 80% quality
                    .toBuffer();
            } catch (sharpErr) {
                console.error(`Error compressing image ${fileName}:`, sharpErr);
                throw new Error(`Failed to compress image: ${sharpErr.message}`);
            }

            // Upload file to Firebase Storage
            try {
                const fileRef = bucket.file(filePath);
                await fileRef.save(compressedBuffer, {
                    metadata: {
                        contentType: 'image/jpeg',
                    },
                });
                await fileRef.makePublic(); // Make the file publicly accessible

                // Return Firebase Storage URL (using the new Firebase Storage domain)
                const firebaseUrl = `https://storage.googleapis.com/${bucket.name}/${filePath}`;
                return firebaseUrl;
            } catch (storageErr) {
                console.error(`Error uploading ${fileName} to Firebase Storage:`, storageErr);
                throw storageErr;
            }
        });

        const imageUrls = await Promise.all(uploadPromises);
        res.status(200).json({ imageUrls });
    } catch (err) {
        console.error('Error uploading images to Firebase Storage:', err);
        res.status(500).json({ error: { message: 'Failed to upload images', details: err.message } });
    }
});

// Endpoint to delete images from Firebase Storage
app.delete('/api/delete-image', async (req, res) => {
    try {
        const { url } = req.body;
        // Accept both old appspot.com format and new storage.googleapis.com format
        const isOldFormat = url && url.startsWith('https://firebasestorage.googleapis.com/v0/b/lepdo-793ba.appspot.com/o/');
        const isNewFormat = url && url.startsWith('https://storage.googleapis.com/lepdo-793ba.firebasestorage.app/');
        if (!url || (!isOldFormat && !isNewFormat)) {
            return res.status(400).json({ error: { message: 'Invalid or missing image URL' } });
        }

        // Extract file path from URL
        let filePath;
        if (isOldFormat) {
            const urlObj = new URL(url);
            filePath = decodeURIComponent(urlObj.pathname.split('/o/')[1]);
        } else {
            // New format: https://storage.googleapis.com/BUCKET_NAME/PATH
            const urlObj = new URL(url);
            const pathParts = urlObj.pathname.split('/');
            // Skip first 3 parts: '', 'storage.googleapis.com', 'BUCKET_NAME'
            filePath = pathParts.slice(3).join('/');
        }

        // Delete the file from Firebase Storage
        await bucket.file(filePath).delete();

        res.status(200).json({ message: 'Image deleted successfully' });
    } catch (err) {
        console.error('Error deleting image from Firebase Storage:', err);
        res.status(500).json({ error: { message: 'Failed to delete image', details: err.message } });
    }
});

// Get all diamonds
app.get('/api/diamonds', async (req, res) => {
    try {
        const snapshot = await db.collection('diamonds').get();
        const diamonds = snapshot.docs.map(doc => ({ id: parseInt(doc.id), ...doc.data() }));
        res.json(diamonds);
    } catch (err) {
        console.error('Error fetching diamonds:', err);
        res.status(500).json({ error: { message: 'Failed to load diamond data' } });
    }
});

// Add a new diamond
app.post('/api/diamonds', async (req, res) => {
    try {
        const newDiamond = req.body;

        // Validate required fields but skip shape validation
        if (!newDiamond.SHAPE || newDiamond.MM === undefined || typeof newDiamond['PRICE/CT'] !== 'number') {
            return res.status(400).json({
                error: { message: 'Invalid input: SHAPE, MM, and PRICE/CT are required, and PRICE/CT must be a number' }
            });
        }

        // Validate MM for ROUND shape
        if (newDiamond.SHAPE === 'ROUND' && typeof newDiamond.MM !== 'number') {
            return res.status(400).json({
                error: { message: 'MM must be a number for ROUND shape' }
            });
        }

        newDiamond.id = await getNextId('diamonds');
        newDiamond['MM & SHAPE'] = `${newDiamond.SHAPE}-${newDiamond.MM} MM`;

        await db.collection('diamonds').doc(newDiamond.id.toString()).set(sanitizeData(newDiamond));
        res.status(201).json(newDiamond);
    } catch (err) {
        console.error('Error adding diamond:', err);
        res.status(500).json({ error: { message: 'Failed to add diamond' } });
    }
});

// Helper function to normalize MM values for comparison
function normalizeMM(mm) {
    if (typeof mm === 'string') {
        const parts = mm.split('x').map(part => parseFloat(part.trim()).toFixed(2));
        return parts.length > 1 ? parts.join(' x ') : parts[0];
    }
    return parseFloat(mm).toFixed(2);
}

// Updated PUT /api/diamonds/:id endpoint
async function updateDiamondAndRefresh(id, diamondData) {
    await fetch(`/api/diamonds/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(diamondData)
    });

    // Wait briefly to ensure Firestore updates propagate
    await new Promise(resolve => setTimeout(resolve, 1000));

    const response = await fetch('/api/metadata', {
        headers: { 'Cache-Control': 'no-cache' }
    });
    const metadata = await response.json();
    // Update UI with metadata
}

app.put('/api/diamonds/:id', async (req, res) => {
    try {
        const id = req.params.id;
        const updatedDiamond = req.body;

        // Normalize and validate input
        updatedDiamond.SHAPE = updatedDiamond.SHAPE?.trim().toUpperCase();
        if (!updatedDiamond.SHAPE || updatedDiamond.MM === undefined || typeof updatedDiamond['PRICE/CT'] !== 'number') {
            return res.status(400).json({
                error: { message: 'Invalid input: SHAPE, MM, and PRICE/CT are required, and PRICE/CT must be a number' }
            });
        }

        const diamondData = {
            id: parseInt(id),
            SHAPE: updatedDiamond.SHAPE,
            MM: updatedDiamond.MM,
            'PRICE/CT': parseFloat(updatedDiamond['PRICE/CT']).toFixed(2),
            'MM & SHAPE': `${updatedDiamond.SHAPE}-${updatedDiamond.MM} MM`,
            NATURAL: parseInt(updatedDiamond.NATURAL) || 0,
            MOISS: parseInt(updatedDiamond.MOISS) || 350
        };

        let batchUpdates = [];

        const result = await db.runTransaction(async (transaction) => {
            const diamondRef = db.collection('diamonds').doc(id);
            const diamondDoc = await transaction.get(diamondRef);
            if (!diamondDoc.exists) {
                throw new Error('Diamond not found');
            }
            const metadataSnapshot = await transaction.get(db.collection('metadata'));
            const metadataDocs = metadataSnapshot.docs.filter(doc => !doc.data().storedInCloudStorage);

            const metadataWithSubcollections = [];
            for (const doc of metadataDocs) {
                const diamondItemsSnapshot = await transaction.get(
                    db.collection('metadata').doc(doc.id).collection('diamondItems')
                );
                const metalSummarySnapshot = await transaction.get(
                    db.collection('metadata').doc(doc.id).collection('metalSummary')
                );
                console.log(`Pre-transaction: metalSummary docs in ${doc.id}:`, metalSummarySnapshot.docs.map(d => d.id));
                metadataWithSubcollections.push({
                    doc,
                    diamondItems: diamondItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() })),
                    metalSummaries: metalSummarySnapshot.docs.map(d => ({ id: d.id, ...d.data() }))
                });
            }

            transaction.set(diamondRef, sanitizeData(diamondData));
            console.log(`Diamond document ${id} set in transaction`);

            let writeCount = 1;

            for (const { doc, diamondItems, metalSummaries } of metadataWithSubcollections) {
                const quotation = doc.data();
                console.log(`Processing Firestore metadata document ${doc.id}`);

                let metadataUpdated = false;
                let totalDiamondAmount = 0;
                const updatedDiamondItems = diamondItems.map(item => {
                    if (
                        item.shape &&
                        item.mm &&
                        item.totalWeightCt &&
                        item.shape.toUpperCase() === diamondData.SHAPE &&
                        normalizeMM(item.mm) === normalizeMM(diamondData.MM)
                    ) {
                        console.log(`Matching diamondItem ${item.id} in metadata ${doc.id}`);
                        const newPricePerCt = parseFloat(diamondData['PRICE/CT']).toFixed(2);
                        const newTotal = (parseFloat(item.totalWeightCt) * parseFloat(newPricePerCt)).toFixed(2);
                        
                        // Also update natural and moiss prices if they changed
                        const newNaturalPriceCt = parseFloat(diamondData.NATURAL) || 0;
                        const newMoissPriceCt = parseFloat(diamondData.MOISS) || 0;
                        const newNaturalTotal = (parseFloat(item.totalWeightCt) * newNaturalPriceCt).toFixed(2);
                        const newMoissTotal = (parseFloat(item.totalWeightCt) * newMoissPriceCt).toFixed(2);
                        
                        metadataUpdated = true;
                        return { 
                            ...item, 
                            pricePerCt: newPricePerCt, 
                            total: newTotal,
                            naturalPriceCt: newNaturalPriceCt,
                            naturalTotal: newNaturalTotal,
                            moissPriceCt: newMoissPriceCt,
                            moissTotal: newMoissTotal
                        };
                    }
                    return item;
                });

                totalDiamondAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0)
                    .toFixed(2);
                
                // Also calculate totalNatAmount and totalMoissAmount from diamond items
                const totalNatAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.naturalTotal) || 0), 0)
                    .toFixed(2);
                
                const totalMoissAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.moissTotal) || 0), 0)
                    .toFixed(2);
                
                console.log(`Calculated totals for metadata ${doc.id}: totalDiamondAmount=${totalDiamondAmount}, totalNatAmount=${totalNatAmount}, totalMoissAmount=${totalMoissAmount}`);

                if (metadataUpdated) {
                    updatedDiamondItems.forEach(item => {
                        const itemRef = db.collection('metadata').doc(doc.id).collection('diamondItems').doc(item.id);
                        console.log(`Setting diamondItem ${item.id} in metadata ${doc.id}:`, item);
                        transaction.set(itemRef, sanitizeData(item));
                        batchUpdates.push(`diamondItem ${item.id} in metadata ${doc.id}`);
                        writeCount++;
                    });

                    const updatedMetalSummaries = metalSummaries.map(summary => {
                        // Only update existing fields, don't add new ones
                        const updatedSummary = {
                            ...summary
                        };
                        
                        // Update existing fields
                        if ('totalDiamondAmount' in summary) {
                            updatedSummary.totalDiamondAmount = totalDiamondAmount;
                        }
                        if ('naturalTotalAmount' in summary) {
                            updatedSummary.naturalTotalAmount = totalNatAmount;
                        }
                        if ('moissTotalAmount' in summary) {
                            updatedSummary.moissTotalAmount = totalMoissAmount;
                        }
                        
                        // Always recalculate lgd, natural, moiss if they exist
                        // Formula: lgd = totalDiamondAmount + metalTotal
                        //         natural = naturalTotalAmount + metalTotal
                        //         moiss = moissTotalAmount + metalTotal
                        // Handle empty strings, null, undefined by treating them as 0
                        const metalTotalNum = parseFloat(summary.metalTotal ?? summary.totalMetal) || 0;
                        const diamondAmountNum = parseFloat(totalDiamondAmount) || 0;
                        const natAmountNum = parseFloat(totalNatAmount) || 0;
                        const moissAmountNum = parseFloat(totalMoissAmount) || 0;
                        
                        console.log(`Calculation: summary.id=${summary.id}, metalTotalNum=${metalTotalNum}, diamondAmountNum=${diamondAmountNum}, lgd=${(metalTotalNum + diamondAmountNum).toFixed(2)}`);
                        
                        if ('lgd' in summary) {
                            updatedSummary.lgd = (metalTotalNum + diamondAmountNum).toFixed(2);
                        }
                        if ('natural' in summary) {
                            updatedSummary.natural = (metalTotalNum + natAmountNum).toFixed(2);
                        }
                        if ('moiss' in summary) {
                            updatedSummary.moiss = (metalTotalNum + moissAmountNum).toFixed(2);
                        }
                        
                        console.log(`Preparing metalSummary ${summary.id} in metadata ${doc.id}: totalDiamondAmount=${totalDiamondAmount}, naturalTotalAmount=${totalNatAmount}, moissTotalAmount=${totalMoissAmount}, lgd=${updatedSummary.lgd || 'N/A'}, natural=${updatedSummary.natural || 'N/A'}, moiss=${updatedSummary.moiss || 'N/A'}`);
                        
                        return updatedSummary;
                    });

                    const mainDocUpdates = {};
                    if (quotation.summary?.totalDiamondAmount !== undefined) {
                        mainDocUpdates['summary.totalDiamondAmount'] = totalDiamondAmount;
                    }
                    if (quotation.summary?.totalNatAmount !== undefined) {
                        mainDocUpdates['summary.totalNatAmount'] = totalNatAmount;
                    }
                    if (quotation.summary?.totalMoissAmount !== undefined) {
                        mainDocUpdates['summary.totalMoissAmount'] = totalMoissAmount;
                    }
                    if (quotation.summary?.metalSummary !== undefined) {
                        mainDocUpdates['summary.metalSummary'] = updatedMetalSummaries.map(s => {
                            const { id, ...summaryData } = s;
                            return sanitizeData(summaryData);
                        });
                    }
                    transaction.update(db.collection('metadata').doc(doc.id), mainDocUpdates);
                    batchUpdates.push(`summary in metadata ${doc.id} (totalDiamondAmount, totalNatAmount, totalMoissAmount and metalSummary array) updated`);
                    writeCount++;

                    updatedMetalSummaries.forEach(summary => {
                        // Validate that required fields exist (based on original structure)
                        if (!summary.totalDiamondAmount) {
                            console.error(`Invalid metalSummary ${summary.id} in metadata ${doc.id}: missing totalDiamondAmount`, summary);
                            throw new Error(`Invalid metalSummary ${summary.id} in metadata ${doc.id}: missing totalDiamondAmount`);
                        }
                        const summaryRef = db.collection('metadata').doc(doc.id).collection('metalSummary').doc(summary.id);
                        console.log(`Setting metalSummary ${summary.id} in metadata ${doc.id}:`, summary);
                        transaction.set(summaryRef, sanitizeData(summary));
                        batchUpdates.push(`metalSummary ${summary.id} in metadata ${doc.id}`);
                        writeCount++;
                    });
                }

                console.log(`Write count for metadata ${doc.id}: ${writeCount}`);
            }

            console.log(`Total writes in transaction: ${writeCount}`);
            return { diamondData, batchUpdates };
        });

        // Handle Cloud Storage updates
        const cloudUpdates = [];
        const metadataCloudSnapshot = await db.collection('metadata')
            .where('storedInCloudStorage', '==', true)
            .get();

        for (const doc of metadataCloudSnapshot.docs) {
            const quotation = doc.data();
            if (!quotation.storagePath) {
                console.warn(`No storagePath for metadata ${doc.id}, skipping`);
                continue;
            }

            try {
                console.log(`Processing Cloud Storage metadata ${doc.id}`);
                const file = bucket.file(quotation.storagePath);
                const [contents] = await file.download();
                let metadata = JSON.parse(contents.toString());

                let metadataUpdated = false;
                let totalDiamondAmount = 0;
                const updatedDiamondItems = metadata.diamondItems.map(item => {
                    if (
                        item.shape &&
                        item.mm &&
                        item.totalWeightCt &&
                        item.shape.toUpperCase() === diamondData.SHAPE &&
                        normalizeMM(item.mm) === normalizeMM(diamondData.MM)
                    ) {
                        const newPricePerCt = parseFloat(diamondData['PRICE/CT']).toFixed(2);
                        const newTotal = (parseFloat(item.totalWeightCt) * parseFloat(newPricePerCt)).toFixed(2);
                        
                        // Also update natural and moiss prices if they changed
                        const newNaturalPriceCt = parseFloat(diamondData.NATURAL) || 0;
                        const newMoissPriceCt = parseFloat(diamondData.MOISS) || 0;
                        const newNaturalTotal = (parseFloat(item.totalWeightCt) * newNaturalPriceCt).toFixed(2);
                        const newMoissTotal = (parseFloat(item.totalWeightCt) * newMoissPriceCt).toFixed(2);
                        
                        metadataUpdated = true;
                        return { 
                            ...item, 
                            pricePerCt: newPricePerCt, 
                            total: newTotal,
                            naturalPriceCt: newNaturalPriceCt,
                            naturalTotal: newNaturalTotal,
                            moissPriceCt: newMoissPriceCt,
                            moissTotal: newMoissTotal
                        };
                    }
                    return item;
                });
                metadata.diamondItems = updatedDiamondItems;

                totalDiamondAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0)
                    .toFixed(2);
                
                // Also calculate totalNatAmount and totalMoissAmount from diamond items
                const totalNatAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.naturalTotal) || 0), 0)
                    .toFixed(2);
                
                const totalMoissAmount = updatedDiamondItems
                    .reduce((sum, item) => sum + (parseFloat(item.moissTotal) || 0), 0)
                    .toFixed(2);

                if (metadataUpdated) {
                    if (metadata.summary?.totalDiamondAmount !== undefined) {
                        metadata.summary.totalDiamondAmount = totalDiamondAmount;
                    }
                    if (metadata.summary?.totalNatAmount !== undefined) {
                        metadata.summary.totalNatAmount = totalNatAmount;
                    }
                    if (metadata.summary?.totalMoissAmount !== undefined) {
                        metadata.summary.totalMoissAmount = totalMoissAmount;
                    }
                    if (metadata.summary?.metalSummary) {
                        metadata.summary.metalSummary = metadata.summary.metalSummary.map(summary => {
                            const updatedSummary = { ...summary };
                            
                            if ('totalDiamondAmount' in summary) {
                                updatedSummary.totalDiamondAmount = totalDiamondAmount;
                            }
                            if ('naturalTotalAmount' in summary) {
                                updatedSummary.naturalTotalAmount = totalNatAmount;
                            }
                            if ('moissTotalAmount' in summary) {
                                updatedSummary.moissTotalAmount = totalMoissAmount;
                            }
                            
                            // Formula: lgd = totalDiamondAmount + metalTotal
                            //         natural = naturalTotalAmount + metalTotal
                            //         moiss = moissTotalAmount + metalTotal
                            const metalTotalNum = parseFloat(summary.metalTotal ?? summary.totalMetal) || 0;
                            const diamondAmountNum = parseFloat(totalDiamondAmount) || 0;
                            const natAmountNum = parseFloat(totalNatAmount) || 0;
                            const moissAmountNum = parseFloat(totalMoissAmount) || 0;
                            
                            if ('lgd' in summary) {
                                updatedSummary.lgd = (metalTotalNum + diamondAmountNum).toFixed(2);
                            }
                            if ('natural' in summary) {
                                updatedSummary.natural = (metalTotalNum + natAmountNum).toFixed(2);
                            }
                            if ('moiss' in summary) {
                                updatedSummary.moiss = (metalTotalNum + moissAmountNum).toFixed(2);
                            }
                            
                            return updatedSummary;
                        });
                    }

                    await bucket.file(quotation.storagePath).save(JSON.stringify(metadata), {
                        contentType: 'application/json'
                    });
                    cloudUpdates.push({
                        ref: db.collection('metadata').doc(doc.id),
                        data: { 
                            'summary.totalDiamondAmount': totalDiamondAmount,
                            'summary.totalNatAmount': totalNatAmount,
                            'summary.totalMoissAmount': totalMoissAmount
                        }
                    });
                }
            } catch (storageErr) {
                console.error(`Error processing Cloud Storage metadata ${doc.id}:`, storageErr);
            }
        }

        if (cloudUpdates.length > 0) {
            const batch = db.batch();
            cloudUpdates.forEach(update => {
                batch.update(update.ref, update.data);
            });
            await batch.commit();
        }

        for (const update of result.batchUpdates) {
            if (update.includes('metalSummary')) {
                const [_, itemId, , , metadataId] = update.split(' ');
                const summaryRef = db.collection('metadata').doc(metadataId).collection('metalSummary').doc(itemId);
                const summaryDoc = await summaryRef.get();
                if (summaryDoc.exists) {
                    console.log(`Verified metalSummary ${itemId} in ${metadataId}:`, summaryDoc.data());
                } else {
                    console.error(`Verification failed: metalSummary ${itemId} in ${metadataId} not found`);
                }
            }
        }

        res.json({
            diamond: result.diamondData,
            updatedMetadata: result.batchUpdates,
            updatedCloudMetadata: cloudUpdates.map(update => update.ref.id)
        });
    } catch (err) {
        console.error('Error updating diamond:', err.stack);
        if (err.message === 'Diamond not found') {
            return res.status(404).json({ error: { message: 'Diamond not found' } });
        }
        if (err.code === 8 && err.message.includes('Quota exceeded')) {
            return res.status(429).json({ error: { message: 'Firestore quota exceeded. Please try again later or upgrade your plan.' } });
        }
        return res.status(500).json({ error: { message: 'Failed to update diamond', details: err.message, stack: err.stack } });
    }
});

// Delete a diamond
app.delete('/api/diamonds/:id', async (req, res) => {
    try {
        const id = req.params.id;
        const diamondRef = db.collection('diamonds').doc(id);
        const diamondDoc = await diamondRef.get();
        if (!diamondDoc.exists) {
            return res.status(404).json({ error: { message: 'Diamond not found' } });
        }

        await diamondRef.delete();
        res.json({ message: 'Diamond deleted successfully' });
    } catch (err) {
        console.error('Error deleting diamond:', err);
        res.status(500).json({ error: { message: 'Failed to delete diamond' } });
    }
});

// Get all quotations (summary view) with pagination and filtering
app.get('/api/metadata', async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    try {
        const {
            limit=1000000000,
            startAfter,
            search,
            category,
            sku,
            dateFrom,
            dateTo
        } = req.query;
        
        let query = db.collection('metadata');

        if (category) {
            query = query.where('identification.category', '==', category);
        }
        if (sku) {
            query = query.where('identification.idSku', '==', sku);
        }
        if (dateFrom) {
            query = query.where('quotationDate', '>=', new Date(dateFrom));
        }
        if (dateTo) {
            const toDateObj = new Date(dateTo);
            toDateObj.setHours(23, 59, 59, 999);
            query = query.where('quotationDate', '<=', toDateObj);
        }

        const totalCountSnapshot = await query.get();
        const totalCount = totalCountSnapshot.size;

        query = query.orderBy('quotationDate', 'desc');

        if (startAfter) {
            const lastVisibleDoc = await db.collection('metadata').doc(startAfter).get();
            if (lastVisibleDoc.exists) {
                query = query.startAfter(lastVisibleDoc);
            }
        }
        query = query.limit(parseInt(limit));

        const snapshot = await query.get();
        const metadataSummaries = [];

        // Fetch full data for each quotation
        for (const doc of snapshot.docs) {
            const data = doc.data();
            let fullQuotation = { ...data, quotationId: data.quotationId || doc.id };

            if (data.storedInCloudStorage && data.storagePath) {
                try {
                    const file = bucket.file(data.storagePath);
                    const [contents] = await file.download();
                    fullQuotation = { ...JSON.parse(contents.toString()), quotationId: doc.id };
                } catch (storageErr) {
                    console.error(`Error downloading quotation ${doc.id} from Cloud Storage:`, storageErr);
                    continue; // Skip if Cloud Storage fetch fails
                }
            } else {
                const [diamondItemsSnapshot, metalItemsSnapshot, metalSummarySnapshot] = await Promise.all([
                    db.collection('metadata').doc(doc.id).collection('diamondItems').get(),
                    db.collection('metadata').doc(doc.id).collection('metalItems').get(),
                    db.collection('metadata').doc(doc.id).collection('metalSummary').get()
                ]);
                fullQuotation.diamondItems = diamondItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                fullQuotation.metalItems = metalItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                if (!fullQuotation.summary) fullQuotation.summary = {};
                fullQuotation.summary.metalSummary = metalSummarySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            }

            metadataSummaries.push(fullQuotation);
        }

        res.json({
            quotations: metadataSummaries,
            totalCount: totalCount,
            hasNextPage: metadataSummaries.length === parseInt(limit) && metadataSummaries.length > 0
        });
    } catch (err) {
        console.error('Error fetching metadata summaries:', err);
        res.status(500).json({ error: { message: 'Failed to load metadata summaries', details: err.message } });
    }
});

// Get a single quotation (detailed view)
app.get('/api/metadata/:id', async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    try {
        const id = req.params.id;
        const docRef = db.collection('metadata').doc(id);
        const doc = await docRef.get();

        if (!doc.exists) {
            return res.status(404).json({ error: { message: 'Quotation not found' } });
        }

        const data = doc.data();

        if (data.storedInCloudStorage) {
            if (!data.storagePath) {
                console.error(`Quotation ${id} is marked as stored in cloud but has no storagePath.`);
                return res.status(500).json({ error: { message: 'Quotation data configuration error.' } });
            }
            try {
                const file = bucket.file(data.storagePath);
                const [contents] = await file.download();
                const fullQuotation = JSON.parse(contents.toString());
                if (!fullQuotation.quotationId) fullQuotation.quotationId = id;
                return res.json(fullQuotation);
            } catch (storageErr) {
                console.error(`Error downloading quotation ${id} from Cloud Storage:`, storageErr);
                return res.status(500).json({ error: { message: 'Failed to load full quotation data from storage', details: storageErr.message } });
            }
        } else {
            const [diamondItemsSnapshot, metalItemsSnapshot, metalSummarySnapshot] = await Promise.all([
                db.collection('metadata').doc(id).collection('diamondItems').get(),
                db.collection('metadata').doc(id).collection('metalItems').get(),
                db.collection('metadata').doc(id).collection('metalSummary').get()
            ]);
            data.diamondItems = diamondItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            data.metalItems = metalItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            if (!data.summary) data.summary = {};
            data.summary.metalSummary = metalSummarySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            if (!data.quotationId) data.quotationId = id;
            return res.json(data);
        }
    } catch (err) {
        console.error(`Error fetching metadata for ID ${req.params.id}:`, err);
        res.status(500).json({ error: { message: 'Failed to load quotation details', details: err.message } });
    }
});

// Delete a quotation
app.delete('/api/metadata/:id', async (req, res) => {
    try {
        const id = req.params.id;
        const docRef = db.collection('metadata').doc(id);
        const doc = await docRef.get();
        if (!doc.exists) {
            return res.status(404).json({ error: { message: 'Quotation not found' } });
        }

        const quotationData = doc.data();

        if (quotationData.identification && Array.isArray(quotationData.identification.images)) {
            const deleteImagePromises = quotationData.identification.images.map(async (url) => {
                // Accept both old appspot.com format and new storage.googleapis.com format
                const isOldFormat = url.startsWith('https://firebasestorage.googleapis.com/v0/b/lepdo-793ba.appspot.com/o/');
                const isNewFormat = url.startsWith('https://storage.googleapis.com/lepdo-793ba.firebasestorage.app/');
                if (!isOldFormat && !isNewFormat) {
                    console.warn(`Invalid Firebase Storage URL for image: ${url}`);
                    return;
                }

                try {
                    const urlObj = new URL(url);
                    const filePath = decodeURIComponent(urlObj.pathname.split('/o/')[1]);

                    await bucket.file(filePath).delete();
                } catch (err) {
                    console.error(`Error deleting image ${url} from Firebase Storage:`, err);
                }
            });

            await Promise.all(deleteImagePromises);
        }

        const subcollections = ['diamondItems', 'metalItems', 'metalSummary'];
        for (const subcollection of subcollections) {
            const snapshot = await db.collection('metadata').doc(id).collection(subcollection).get();
            const batch = db.batch();
            snapshot.docs.forEach(doc => batch.delete(doc.ref));
            await batch.commit();
        }

        await docRef.delete();
        res.json({ message: 'Quotation and associated images deleted successfully' });
    } catch (err) {
        console.error('Error deleting quotation or images:', err);
        res.status(500).json({ error: { message: 'Failed to delete quotation or images', details: err.message } });
    }
});

// Save a quotation
app.post('/api/save-quotation', async (req, res) => {
    const newQuotation = req.body;

    if (!newQuotation.identification?.idSku || !newQuotation.metalItems || !newQuotation.summary) {
        console.error('Validation failed: Missing idSku, metalItems, or summary');
        return res.status(400).json({ 
            error: { message: 'Invalid quotation: idSku, metalItems, and summary are required' }
        });
    }

    if (!Array.isArray(newQuotation.summary.metalSummary) || newQuotation.summary.metalSummary.length === 0) {
        console.error('Validation failed: metalSummary is empty or not an array');
        return res.status(400).json({ 
            error: { message: 'Invalid quotation: At least one metalSummary item is required' }
        });
    }

    try {
        const nextId = await getNextId('quotations');
        const docId = `Q-${String(nextId).padStart(5, '0')}`;
        newQuotation.quotationId = docId;

        const docRef = db.collection('metadata').doc(docId);

        const doc = await docRef.get();
        if (doc.exists) {
            console.error(`Quotation ${docId} already exists`);
            return res.status(400).json({ error: { message: `Quotation ${docId} already exists` } });
        }

        if (Array.isArray(newQuotation.diamondItems)) {
            newQuotation.diamondItems.forEach(item => {
                if (item.shape) {
                    item.shape = item.shape.trim().toUpperCase();
                }
            });
        }

        const mainDoc = sanitizeData({
            quotationId: docId,
            identification: {
                idSku: newQuotation.identification.idSku,
                category: newQuotation.identification.category,
                images: newQuotation.identification.images
            },
            quotationDate: newQuotation.quotationDate ? new Date(newQuotation.quotationDate) : new Date(),
            summary: {
                idSku: newQuotation.summary.idSku,
                category: newQuotation.summary.category,
                totalDiamondAmount: newQuotation.summary.totalDiamondAmount,
                totalNatAmount: newQuotation.summary.totalNatAmount || '0',
                totalMoissAmount: newQuotation.summary.totalMoissAmount || '0',
                metalSummary: newQuotation.summary.metalSummary
            }
        });

        const mainDocSize = getDocumentSize(mainDoc);
        if (mainDocSize > 1_000_000) {
            console.warn(`Quotation ${docId} exceeds 1 MB. Storing in Cloud Storage.`);
            const storagePath = `quotations/${docId}.json`;
            const cloudData = {
                ...newQuotation,
                summary: {
                    ...newQuotation.summary,
                    metalSummary: newQuotation.summary.metalSummary
                }
            };
            await bucket.file(storagePath).save(JSON.stringify(cloudData), {
                contentType: 'application/json'
            });
            await docRef.set({
                quotationId: docId,
                storagePath,
                storedInCloudStorage: true
            });
            return res.status(200).json({ message: `Quotation ${docId} saved in Cloud Storage`, quotationId: docId });
        }

        await docRef.set(mainDoc);

        const batch = db.batch();
        if (Array.isArray(newQuotation.metalItems) && newQuotation.metalItems.length > 0) {
            newQuotation.metalItems.forEach((item, index) => {
                if (!item.purity || !item.grams || !item.ratePerGram) return;
                const itemRef = docRef.collection('metalItems').doc(`item_${index}`);
                batch.set(itemRef, sanitizeData(item));
            });
        }
        if (Array.isArray(newQuotation.diamondItems) && newQuotation.diamondItems.length > 0) {
            newQuotation.diamondItems.forEach((item, index) => {
                if (!item.shape || !item.mm || !item.pricePerCt || !item.totalWeightCt) return;
                const itemRef = docRef.collection('diamondItems').doc(`item_${index}`);
                batch.set(itemRef, sanitizeData(item));
            });
        }
        if (Array.isArray(newQuotation.summary.metalSummary) && newQuotation.summary.metalSummary.length > 0) {
            newQuotation.summary.metalSummary.forEach((item, index) => {
                if (!item.purity || !item.grams) return;
                const itemRef = docRef.collection('metalSummary').doc(`item_${index}`);
                batch.set(itemRef, sanitizeData(item));
            });
        }
        await batch.commit();

        return res.status(200).json({ message: `Quotation ${docId} saved successfully`, quotationId: docId });
    } catch (err) {
        console.error('Error saving quotation:', err);
        return res.status(500).json({ error: { message: 'Failed to save quotation', details: err.message } });
    }
});

// Get metal prices
app.get('/api/prices', async (req, res) => {
    try {
        const doc = await db.collection('metalPrices').doc('prices').get();
        if (!doc.exists) {
            return res.status(404).json({ error: { message: 'Prices not found' } });
        }
        res.json(doc.data());
    } catch (err) {
        console.error('Error fetching prices:', err);
        res.status(500).json({ error: { message: 'Error reading prices', details: err.message } });
    }
});

// Get making charges
app.get('/api/making-charges', async (req, res) => {
    try {
        const doc = await db.collection('makingCharge').doc('prices').get();
        if (!doc.exists) {
            // Return default values if not found
            return res.json({
                "9KT": 800,
                "10KT": 800,
                "14KT": 800,
                "18KT": 800,
                "22KT": 800,
                "24KT": 800,
                "Silver": 800,
                "Platinum": 800
            });
        }
        res.json(doc.data());
    } catch (err) {
        console.error('Error fetching making charges:', err);
        res.status(500).json({ error: { message: 'Error reading making charges', details: err.message } });
    }
});

// Update metal prices
app.post('/api/prices', async (req, res) => {
    try {
        const newPrices = req.body;

        if (!newPrices || typeof newPrices !== 'object') {
            return res.status(400).json({
                error: { message: 'Invalid input: newPrices must be an object' }
            });
        }

        await db.collection('metalPrices').doc('prices').set(sanitizeData(newPrices));

        await db.runTransaction(async (transaction) => {
            const metadataSnapshot = await transaction.get(db.collection('metadata'));
            const firestoreMetadataDocs = metadataSnapshot.docs.filter(doc => !doc.data().storedInCloudStorage);

            const updatesToWrite = [];

            for (const doc of firestoreMetadataDocs) {
                const quotation = doc.data();
                console.log(`Processing Firestore metadata ${doc.id} for price update`);

                const metalItemsSnapshot = await transaction.get(db.collection('metadata').doc(doc.id).collection('metalItems'));
                const metalSummarySnapshot = await transaction.get(db.collection('metadata').doc(doc.id).collection('metalSummary'));

                const metalItems = metalItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                
                const usesAffectedMetal = metalItems.some(metal => newPrices.hasOwnProperty(metal.purity)) ||
                                         (quotation.summary && quotation.summary.metalSummary && quotation.summary.metalSummary.some(summary => newPrices.hasOwnProperty(summary.purity)));

                if (!usesAffectedMetal) {
                    console.log(`Skipping metadata ${doc.id}, no relevant metal purities found for update.`);
                    continue;
                }
                const updatedMetalItems = metalItems.map(metal => {
                    const newRate = newPrices[metal.purity];
                    if (newRate === undefined) {
                        console.error(`Price for purity ${metal.purity} not found in newPrices for metalItem ${metal.id} in ${doc.id}. Available prices:`, newPrices);
                        throw new Error(`Price for ${metal.purity} not found in metalPrice`);
                    }
                    const newTotalMetal = (parseFloat(metal.grams) * parseFloat(newRate)).toFixed(2);
                    return {
                        ...metal,
                        ratePerGram: parseFloat(newRate).toFixed(2),
                        totalMetal: newTotalMetal
                    };
                });

                updatedMetalItems.forEach(metal => {
                    updatesToWrite.push({
                        ref: db.collection('metadata').doc(doc.id).collection('metalItems').doc(metal.id),
                        data: sanitizeData(metal)
                    });
                });

                const metalSummaries = metalSummarySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                const updatedMetalSummaries = metalSummaries.map(summary => {
                    const newRate = newPrices[summary.purity];
                    if (newRate === undefined) {
                        console.error(`Price for purity ${summary.purity} not found in newPrices for metalSummary ${summary.id} in ${doc.id}. Available prices:`, newPrices);
                        throw new Error(`Price for ${summary.purity} not found in metalPrice`);
                    }
                    const newTotalMetal = (parseFloat(summary.grams) * parseFloat(newRate)).toFixed(2);
                    const newMetalTotal = (
                        parseFloat(newTotalMetal) +
                        parseFloat(summary.makingCharges || 0)
                    ).toFixed(2);
                    // Recalculate derived fields (lgd, natural, moiss) based on new metalTotal
                    const newLgd = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.totalDiamondAmount || 0)
                    ).toFixed(2);
                    const newNatural = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.naturalTotalAmount || 0)
                    ).toFixed(2);
                    const newMoiss = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.moissTotalAmount || 0)
                    ).toFixed(2);
                    return {
                        ...summary,
                        ratePerGram: parseFloat(newRate).toFixed(2),
                        totalMetal: newTotalMetal,
                        metalTotal: newMetalTotal,
                        lgd: newLgd,
                        natural: newNatural,
                        moiss: newMoiss,
                        updatedAt: new Date().toISOString()
                    };
                });

                updatedMetalSummaries.forEach(summary => {
                    updatesToWrite.push({
                        ref: db.collection('metadata').doc(doc.id).collection('metalSummary').doc(summary.id),
                        data: sanitizeData(summary)
                    });
                });

                const mainDocData = { ...quotation };
                if (mainDocData.summary && Array.isArray(mainDocData.summary.metalSummary)) {
                    mainDocData.summary.metalSummary = updatedMetalSummaries.map(s => {
                        const { id, ...summaryData } = s;
                        return sanitizeData(summaryData);
                    });
                }

                updatesToWrite.push({
                    ref: db.collection('metadata').doc(doc.id),
                    data: sanitizeData(mainDocData)
                });
            }

            updatesToWrite.forEach(update => {
                console.log(`Writing to ${update.ref.path}:`, update.data);
                transaction.set(update.ref, update.data);
            });
        });

        const cloudMetadataSnapshot = await db.collection('metadata')
            .where('storedInCloudStorage', '==', true)
            .get();

        for (const doc of cloudMetadataSnapshot.docs) {
            const quotationData = doc.data();
            if (!quotationData.storagePath) {
                console.warn(`No storagePath for cloud metadata ${doc.id}, skipping price update`);
                continue;
            }

            try {
                console.log(`Processing Cloud Storage metadata ${doc.id} for price update`);
                const file = bucket.file(quotationData.storagePath);
                const [contents] = await file.download();
                let metadata = JSON.parse(contents.toString());

                let csMetadataUpdated = false;

                const csUsesAffectedMetal = (metadata.metalItems && metadata.metalItems.some(metal => newPrices.hasOwnProperty(metal.purity))) ||
                                           (metadata.summary && metadata.summary.metalSummary && metadata.summary.metalSummary.some(summary => newPrices.hasOwnProperty(summary.purity)));

                if (!csUsesAffectedMetal) {
                    console.log(`Skipping cloud metadata ${doc.id}, no relevant metal purities found for update.`);
                    continue;
                }

                if (metadata.metalItems && Array.isArray(metadata.metalItems)) {
                    metadata.metalItems = metadata.metalItems.map(metal => {
                        const newRate = newPrices[metal.purity];
                        if (newRate !== undefined) {
                            csMetadataUpdated = true;
                            const newTotalMetal = (parseFloat(metal.grams) * parseFloat(newRate)).toFixed(2);
                            return { ...metal, ratePerGram: parseFloat(newRate).toFixed(2), totalMetal: newTotalMetal };
                        }
                        return metal;
                    });
                }

                if (metadata.summary && metadata.summary.metalSummary && Array.isArray(metadata.summary.metalSummary)) {
                    metadata.summary.metalSummary = metadata.summary.metalSummary.map(summary => {
                        const newRate = newPrices[summary.purity];
                        if (newRate !== undefined) {
                            csMetadataUpdated = true;
                            const newTotalMetal = (parseFloat(summary.grams) * parseFloat(newRate)).toFixed(2);
                            const newMetalTotal = (parseFloat(newTotalMetal) + parseFloat(summary.makingCharges || 0)).toFixed(2);
                            // Recalculate derived fields (lgd, natural, moiss) based on new metalTotal
                            const newLgd = (parseFloat(newMetalTotal) + parseFloat(summary.totalDiamondAmount || 0)).toFixed(2);
                            const newNatural = (parseFloat(newMetalTotal) + parseFloat(summary.naturalTotalAmount || 0)).toFixed(2);
                            const newMoiss = (parseFloat(newMetalTotal) + parseFloat(summary.moissTotalAmount || 0)).toFixed(2);
                            return { 
                                ...summary, 
                                ratePerGram: parseFloat(newRate).toFixed(2), 
                                totalMetal: newTotalMetal,
                                metalTotal: newMetalTotal,
                                lgd: newLgd,
                                natural: newNatural,
                                moiss: newMoiss,
                                updatedAt: new Date().toISOString() 
                            };
                        }
                        return summary;
                    });
                }

                if (csMetadataUpdated) {
                    await bucket.file(quotationData.storagePath).save(JSON.stringify(metadata), {
                        contentType: 'application/json'
                    });
                    console.log(`Cloud metadata ${doc.id} updated with new prices.`);
                }

            } catch (storageErr) {
                console.error(`Error processing Cloud Storage metadata ${doc.id} for price update:`, storageErr);
            }
        }

        res.json({ message: 'Prices and metadata updated successfully' });
    } catch (err) {
        console.error('Error updating prices and metadata:', err);
        res.status(500).json({ error: { message: 'Error updating prices and metadata', details: err.message } });
    }
});

// Update making charges
app.post('/api/making-charges', async (req, res) => {
    try {
        const newMakingCharges = req.body;

        if (!newMakingCharges || typeof newMakingCharges !== 'object') {
            return res.status(400).json({
                error: { message: 'Invalid input: newMakingCharges must be an object' }
            });
        }

        await db.collection('makingCharge').doc('prices').set(sanitizeData(newMakingCharges));

        // Update all quotations with new making charges
        await db.runTransaction(async (transaction) => {
            const metadataSnapshot = await transaction.get(db.collection('metadata'));
            const firestoreMetadataDocs = metadataSnapshot.docs.filter(doc => !doc.data().storedInCloudStorage);

            const updatesToWrite = [];

            for (const doc of firestoreMetadataDocs) {
                const quotation = doc.data();
                console.log(`Processing Firestore metadata ${doc.id} for making charges update`);

                const metalItemsSnapshot = await transaction.get(db.collection('metadata').doc(doc.id).collection('metalItems'));
                const metalSummarySnapshot = await transaction.get(db.collection('metadata').doc(doc.id).collection('metalSummary'));

                const metalItems = metalItemsSnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                
                const usesAffectedMetal = metalItems.some(metal => newMakingCharges.hasOwnProperty(metal.purity)) ||
                                         (quotation.summary && quotation.summary.metalSummary && quotation.summary.metalSummary.some(summary => newMakingCharges.hasOwnProperty(summary.purity)));

                if (!usesAffectedMetal) {
                    console.log(`Skipping metadata ${doc.id}, no relevant metal purities found for update.`);
                    continue;
                }

                const updatedMetalItems = metalItems.map(metal => {
                    const newMakingCharge = newMakingCharges[metal.purity];
                    if (newMakingCharge === undefined) {
                        console.error(`Making charge for purity ${metal.purity} not found in newMakingCharges for metalItem ${metal.id} in ${doc.id}. Available making charges:`, newMakingCharges);
                        throw new Error(`Making charge for ${metal.purity} not found in makingCharge`);
                    }
                    const newMetalTotal = (
                        parseFloat(metal.totalMetal || 0) +
                        parseFloat(newMakingCharge)
                    ).toFixed(2);
                    return {
                        ...metal,
                        makingCharges: parseFloat(newMakingCharge).toFixed(2),
                        metalTotal: newMetalTotal
                    };
                });

                updatedMetalItems.forEach(metal => {
                    updatesToWrite.push({
                        ref: db.collection('metadata').doc(doc.id).collection('metalItems').doc(metal.id),
                        data: sanitizeData(metal)
                    });
                });

                const metalSummaries = metalSummarySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                const updatedMetalSummaries = metalSummaries.map(summary => {
                    const newMakingCharge = newMakingCharges[summary.purity];
                    if (newMakingCharge === undefined) {
                        console.error(`Making charge for purity ${summary.purity} not found in newMakingCharges for metalSummary ${summary.id} in ${doc.id}. Available making charges:`, newMakingCharges);
                        throw new Error(`Making charge for ${summary.purity} not found in makingCharge`);
                    }
                    const newMetalTotal = (
                        parseFloat(summary.totalMetal || 0) +
                        parseFloat(newMakingCharge)
                    ).toFixed(2);
                    // Recalculate derived fields (lgd, natural, moiss) based on new metalTotal
                    const newLgd = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.totalDiamondAmount || 0)
                    ).toFixed(2);
                    const newNatural = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.naturalTotalAmount || 0)
                    ).toFixed(2);
                    const newMoiss = (
                        parseFloat(newMetalTotal) +
                        parseFloat(summary.moissTotalAmount || 0)
                    ).toFixed(2);
                    return {
                        ...summary,
                        makingCharges: parseFloat(newMakingCharge).toFixed(2),
                        metalTotal: newMetalTotal,
                        lgd: newLgd,
                        natural: newNatural,
                        moiss: newMoiss,
                        updatedAt: new Date().toISOString()
                    };
                });

                updatedMetalSummaries.forEach(summary => {
                    updatesToWrite.push({
                        ref: db.collection('metadata').doc(doc.id).collection('metalSummary').doc(summary.id),
                        data: sanitizeData(summary)
                    });
                });

                const mainDocData = { ...quotation };
                if (mainDocData.summary && Array.isArray(mainDocData.summary.metalSummary)) {
                    mainDocData.summary.metalSummary = updatedMetalSummaries.map(s => {
                        const { id, ...summaryData } = s;
                        return sanitizeData(summaryData);
                    });
                }

                updatesToWrite.push({
                    ref: db.collection('metadata').doc(doc.id),
                    data: sanitizeData(mainDocData)
                });
            }

            updatesToWrite.forEach(update => {
                console.log(`Writing to ${update.ref.path}:`, update.data);
                transaction.set(update.ref, update.data);
            });
        });

        // Update Cloud Storage quotations
        const cloudMetadataSnapshot = await db.collection('metadata')
            .where('storedInCloudStorage', '==', true)
            .get();

        for (const doc of cloudMetadataSnapshot.docs) {
            const quotationData = doc.data();
            if (!quotationData.storagePath) {
                console.warn(`No storagePath for cloud metadata ${doc.id}, skipping making charges update`);
                continue;
            }

            try {
                console.log(`Processing Cloud Storage metadata ${doc.id} for making charges update`);
                const file = bucket.file(quotationData.storagePath);
                const [contents] = await file.download();
                let metadata = JSON.parse(contents.toString());

                let csMetadataUpdated = false;

                const csUsesAffectedMetal = (metadata.metalItems && metadata.metalItems.some(metal => newMakingCharges.hasOwnProperty(metal.purity))) ||
                                           (metadata.summary && metadata.summary.metalSummary && metadata.summary.metalSummary.some(summary => newMakingCharges.hasOwnProperty(summary.purity)));

                if (!csUsesAffectedMetal) {
                    console.log(`Skipping cloud metadata ${doc.id}, no relevant metal purities found for update.`);
                    continue;
                }

                if (metadata.metalItems && Array.isArray(metadata.metalItems)) {
                    metadata.metalItems = metadata.metalItems.map(metal => {
                        const newMakingCharge = newMakingCharges[metal.purity];
                        if (newMakingCharge !== undefined) {
                            csMetadataUpdated = true;
                            const newMetalTotal = (parseFloat(metal.totalMetal || 0) + parseFloat(newMakingCharge)).toFixed(2);
                            return { ...metal, makingCharges: parseFloat(newMakingCharge).toFixed(2), metalTotal: newMetalTotal };
                        }
                        return metal;
                    });
                }

                if (metadata.summary && metadata.summary.metalSummary && Array.isArray(metadata.summary.metalSummary)) {
                    metadata.summary.metalSummary = metadata.summary.metalSummary.map(summary => {
                        const newMakingCharge = newMakingCharges[summary.purity];
                        if (newMakingCharge !== undefined) {
                            csMetadataUpdated = true;
                            const newMetalTotal = (parseFloat(summary.totalMetal || 0) + parseFloat(newMakingCharge)).toFixed(2);
                            // Recalculate derived fields (lgd, natural, moiss) based on new metalTotal
                            const newLgd = (parseFloat(newMetalTotal) + parseFloat(summary.totalDiamondAmount || 0)).toFixed(2);
                            const newNatural = (parseFloat(newMetalTotal) + parseFloat(summary.naturalTotalAmount || 0)).toFixed(2);
                            const newMoiss = (parseFloat(newMetalTotal) + parseFloat(summary.moissTotalAmount || 0)).toFixed(2);
                            return { 
                                ...summary, 
                                makingCharges: parseFloat(newMakingCharge).toFixed(2), 
                                metalTotal: newMetalTotal,
                                lgd: newLgd,
                                natural: newNatural,
                                moiss: newMoiss,
                                updatedAt: new Date().toISOString() 
                            };
                        }
                        return summary;
                    });
                }

                if (csMetadataUpdated) {
                    await bucket.file(quotationData.storagePath).save(JSON.stringify(metadata), {
                        contentType: 'application/json'
                    });
                    console.log(`Cloud metadata ${doc.id} updated with new making charges.`);
                }

            } catch (storageErr) {
                console.error(`Error processing Cloud Storage metadata ${doc.id} for making charges update:`, storageErr);
            }
        }

        res.json({ message: 'Making charges and all quotations updated successfully' });
    } catch (err) {
        console.error('Error updating making charges and quotations:', err);
        res.status(500).json({ error: { message: 'Error updating making charges and quotations', details: err.message } });
    }
});

// Get password from database
app.get('/api/config/password', async (req, res) => {
    try {
        const configDoc = await db.collection('config').doc('strongPassword').get();
        if (configDoc.exists && configDoc.data().password) {
            // Return the plain password (not Base64 encoded)
            res.json({ password: configDoc.data().password });
        } else {
            // No password found in database - return null
            res.json({ password: null });
        }
    } catch (err) {
        console.error('Error fetching password from database:', err);
        // Return null on error
        res.json({ password: null });
    }
});

// Update password in database
app.put('/api/config/password', async (req, res) => {
    try {
        const { password } = req.body;
        
        if (!password || password.length < 4) {
            return res.status(400).json({ 
                success: false, 
                message: 'Password must be at least 4 characters.' 
            });
        }

        await db.collection('config').doc('strongPassword').set({ password: password });
        
        res.json({ success: true, message: 'Password updated successfully.' });
    } catch (err) {
        console.error('Error updating password in database:', err);
        res.status(500).json({ 
            success: false, 
            message: 'Failed to update password.' 
        });
    }
});

// Serve frontend
app.get(/^(?!\/api).*/, (req, res) => {
    if (req.accepts('html')) {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
        return;
    }
    res.status(404).json({ error: { message: 'Resource not found' } });
});

// Start the server
app.listen(PORT, async () => {
    try {
        console.log(`Server is running on http://localhost:${PORT}`);
    } catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
});