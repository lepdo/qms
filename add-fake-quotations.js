require('dotenv').config();
const admin = require('firebase-admin');
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: 'lepdo-793ba.firebasestorage.app'
});

const db = admin.firestore();

const categories = ['Necklace', 'Ring', 'Earrings', 'Bracelet', 'Pendant', 'Bangles', 'Jhumka', 'Matamani', 'Chandbali', 'Studs'];
const shapes = ['ROUND', 'OVAL', 'PEAR', 'EMERALD', 'PRINCESS', 'CUSHION', 'ASSCHER'];
const purities = ['18K', '22K', '24K'];
const customers = [
    'Rahul Sharma', 'Priya Patel', 'Amit Kumar', 'Sneha Reddy', 'Vikram Singh',
    'Anjali Gupta', 'Rajesh Verma', 'Meera Iyer', 'Sanjay Joshi', 'Pooja Sharma',
    'Deepak Agarwal', 'Kavitha Menon', 'Arun Prasad', 'Radha Krishnan', 'Gopal Nair',
    'Swati Desai', 'Madhavan Pillai', 'Lakshmi Narayan', 'Harini Ranganathan', 'Srinivasan Iyengar'
];
const designs = [
    'Traditional', 'Modern', 'Antique', 'Fusion', 'Temple', 'Contemporary', 'Classic', 'Vintage', 'Minimalist', 'Royal'
];

function getRandomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function generateRandomDate() {
    const start = new Date(2024, 0, 1);
    const end = new Date();
    const randomDate = new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
    return randomDate;
}

function generateFakeQuotation(index, nextId) {
    const docId = `Q-${String(nextId).padStart(5, '0')}`;
    const category = categories[index % categories.length];
    const quotationDate = generateRandomDate();
    const customer = customers[Math.floor(Math.random() * customers.length)];
    const design = designs[Math.floor(Math.random() * designs.length)];
    
    const numDiamondItems = Math.floor(Math.random() * 5) + 1;
    const numMetalItems = Math.floor(Math.random() * 3) + 1;
    
    let diamondItems = [];
    let totalDiamondAmount = 0;
    
    for (let i = 0; i < numDiamondItems; i++) {
        const shape = getRandomItem(shapes);
        const mm = (Math.random() * 3 + 0.5).toFixed(2);
        const pricePerCt = Math.floor(Math.random() * 15000) + 5000;
        const totalWeightCt = (Math.random() * 2 + 0.1).toFixed(3);
        const total = (parseFloat(totalWeightCt) * pricePerCt).toFixed(2);
        
        totalDiamondAmount += parseFloat(total);
        
        diamondItems.push({
            id: `item_${i}`,
            shape: shape,
            mm: parseFloat(mm),
            pricePerCt: pricePerCt.toString(),
            totalWeightCt: totalWeightCt,
            total: total,
            pieces: Math.floor(Math.random() * 10) + 1,
            clarity: ['VVS', 'VS', 'SI', 'I1'][Math.floor(Math.random() * 4)],
            color: ['D', 'E', 'F', 'G', 'H', 'I', 'J'][Math.floor(Math.random() * 7)]
        });
    }
    
    let metalItems = [];
    for (let i = 0; i < numMetalItems; i++) {
        const purity = getRandomItem(purities);
        const grams = (Math.random() * 20 + 2).toFixed(3);
        const ratePerGram = purity === '18K' ? 4200 : purity === '22K' ? 5100 : 5900;
        const makingCharges = Math.floor(Math.random() * 5000) + 1000;
        const totalMetal = (parseFloat(grams) * ratePerGram).toFixed(2);
        const total = (parseFloat(totalMetal) + makingCharges).toFixed(2);
        
        metalItems.push({
            id: `metal_${i}`,
            purity: purity,
            grams: grams,
            ratePerGram: ratePerGram.toString(),
            makingCharges: makingCharges.toString(),
            totalMetal: totalMetal,
            total: total
        });
    }
    
    let metalSummary = [];
    for (const item of metalItems) {
        const purity = item.purity;
        const totalGrams = metalItems.filter(m => m.purity === purity).reduce((sum, m) => sum + parseFloat(m.grams), 0);
        const totalMakingCharges = metalItems.filter(m => m.purity === purity).reduce((sum, m) => sum + parseFloat(m.makingCharges), 0);
        const totalMetal = (totalGrams * parseFloat(item.ratePerGram)).toFixed(2);
        const total = (parseFloat(totalMetal) + totalMakingCharges + totalDiamondAmount).toFixed(2);
        
        if (!metalSummary.find(ms => ms.purity === purity)) {
            metalSummary.push({
                id: `summary_${purity}`,
                purity: purity,
                grams: totalGrams.toFixed(3),
                ratePerGram: item.ratePerGram,
                makingCharges: totalMakingCharges.toString(),
                totalMetal: totalMetal,
                totalDiamondAmount: totalDiamondAmount.toFixed(2),
                total: total
            });
        }
    }
    
    return {
        quotationId: docId,
        identification: {
            idSku: `SKU-${design.toUpperCase()}-${Date.now()}-${index}`,
            category: category,
            customerName: customer,
            designStyle: design,
            images: []
        },
        quotationDate: admin.firestore.Timestamp.fromDate(quotationDate),
        diamondItems: diamondItems,
        metalItems: metalItems,
        summary: {
            idSku: `SKU-${design.toUpperCase()}-${Date.now()}-${index}`,
            category: category,
            totalDiamondAmount: totalDiamondAmount.toFixed(2),
            totalNatAmount: '0',
            totalMoissAmount: '0',
            metalSummary: metalSummary
        }
    };
}

async function addFakeQuotations() {
    try {
        const counterRef = db.collection('counters').doc('quotations');
        const counterDoc = await counterRef.get();
        let nextId = 1;
        
        if (counterDoc.exists) {
            nextId = counterDoc.data().currentId;
        }
        
        console.log(`Starting to add 50 fake quotations...`);
        console.log(`Starting quotation ID: Q-${String(nextId).padStart(5, '0')}`);
        
        for (let i = 0; i < 50; i++) {
            const quotation = generateFakeQuotation(i, nextId + i);
            const docRef = db.collection('metadata').doc(quotation.quotationId);
            
            await docRef.set({
                quotationId: quotation.quotationId,
                identification: quotation.identification,
                quotationDate: quotation.quotationDate,
                summary: quotation.summary
            });
            
            const batch = db.batch();
            
            quotation.diamondItems.forEach(item => {
                const itemRef = docRef.collection('diamondItems').doc(item.id);
                batch.set(itemRef, item);
            });
            
            quotation.metalItems.forEach(item => {
                const itemRef = docRef.collection('metalItems').doc(item.id);
                batch.set(itemRef, item);
            });
            
            quotation.summary.metalSummary.forEach(item => {
                const itemRef = docRef.collection('metalSummary').doc(item.id);
                batch.set(itemRef, item);
            });
            
            await batch.commit();
            console.log(`Added quotation: ${quotation.quotationId} - ${quotation.identification.category} - ${quotation.quotationDate.toDate().toLocaleDateString()}`);
        }
        
        await counterRef.set({ currentId: nextId + 50 }, { merge: true });
        
        console.log(`Successfully added 50 fake quotations!`);
        console.log(`Last quotation ID: Q-${String(nextId + 49).padStart(5, '0')}`);
        
    } catch (error) {
        console.error('Error adding fake quotations:', error);
    } finally {
        process.exit(0);
    }
}

addFakeQuotations();
