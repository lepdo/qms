# Formula Calculations and Quotation Editing in Firebase Quotation Management System

## Overview

This document explains the formula calculations used in the Firebase Quotation Management System for jewelry quotations. It covers metal pricing, diamond pricing, total calculations, and how quotations are automatically updated when metal or diamond prices change.

## Metal Calculations

### Metal Price Storage
Metal prices are stored in the `metalPrices` collection with document ID `prices`. The structure includes prices for different purities:

```json
{
  "10KT": 4410,
  "14KT": 6077,
  "18KT": 7448,
  "22KT": 9016,
  "24KT": 9800,
  "Silver": 100,
  "Platinum": 3200
}
```

Prices are in ₹ per gram.

### Metal Item Calculations

For each metal item in a quotation:

1. **Rate/Gram (₹)**: Retrieved from current metal prices based on purity
   ```
   rateGrm = metalPrices[purity]
   ```

2. **Total Metal Amount (₹)**: Weight in grams × Rate per gram
   ```
   totalMetalValue = grams × rateGrm
   ```

3. **Making Charges (₹)**: Fixed rate per gram based on purity
   - 10KT, 14KT, 18KT, 22KT, 24KT Gold: 800 ₹/gram
   - Silver: 250 ₹/gram
   - Platinum: 1250 ₹/gram
   ```
   makingCharges = makingChargeRate[purity] × grams
   ```

4. **Total for Metal Item (₹)**: Total Metal + Making Charges
   ```
   total = totalMetalValue + makingCharges
   ```

### Metal Summary Calculations

The metal summary combines all metal items with diamond amounts:

1. **Total Metal Amount (₹)**: Sum of all metal item totalMetalValue
2. **Making Charges (₹)**: Sum of all metal item makingCharges
3. **Total Diamond Amount (₹)**: Sum of all diamond item totals
4. **Grand Total (₹)**: Total Metal + Making Charges + Total Diamond Amount

## Diamond Calculations

### Diamond Data Structure
Diamonds are stored in the `diamonds` collection with the following structure:

```json
{
  "id": 1,
  "SHAPE": "ROUND",
  "MM": 1.5,
  "PRICE/CT": 45000,
  "MM & SHAPE": "ROUND-1.5 MM"
}
```

### Diamond Item Calculations

For each diamond item in a quotation:

1. **Total Weight (CT)**: Pieces × Weight per piece
   ```
   totalWeight = pcs × weightPcs
   ```

2. **Total Amount (₹)**: Total weight × Price per carat
   ```
   diamondTotal = totalWeight × priceCt
   ```

3. **Total Diamond Amount**: Sum of all diamond item totals

## Total Quotation Calculation

### Summary Structure
```json
{
  "idSku": "SKU123",
  "category": "Earrings",
  "totalDiamondAmount": "225000.00",
  "metalSummary": [
    {
      "purity": "18KT",
      "grams": "10.50",
      "ratePerGram": "7448.00",
      "totalMetal": "78204.00",
      "makingCharges": "8400.00",
      "totalDiamondAmount": "225000.00",
      "total": "311604.00"
    }
  ]
}
```

### Grand Total
```
grandTotal = totalMetal + makingCharges + totalDiamondAmount
```

## Price Updates and Automatic Quotation Editing

### Metal Price Updates

When metal prices are updated via `POST /api/prices`, the system automatically:

1. Updates the `metalPrices` document
2. Runs a transaction to update all existing quotations that use affected metal purities
3. For each quotation:
   - Recalculates `ratePerGram`, `totalMetal`, and `total` for each metal item
   - Updates metal summary with new totals
   - Updates both Firestore documents and Cloud Storage files

**Transaction Process:**
- Fetches all metadata documents (quotations)
- For each quotation, checks if it uses updated metal purities
- Updates metalItems and metalSummary subcollections
- Updates main document summary

### Diamond Price Updates

When diamond prices are updated via `PUT /api/diamonds/:id`, the system automatically:

1. Updates the diamond document in `diamonds` collection
2. Runs a transaction to find all quotations using that diamond (matching SHAPE and MM)
3. For matching quotations:
   - Updates `pricePerCt` and `total` for affected diamond items
   - Recalculates `totalDiamondAmount`
   - Updates metal summary totals
   - Updates both Firestore and Cloud Storage

**Matching Logic:**
```javascript
if (item.shape.toUpperCase() === diamondData.SHAPE &&
    normalizeMM(item.mm) === normalizeMM(diamondData.MM)) {
  // Update price and recalculate total
}
```

**Normalization Function:**
```javascript
function normalizeMM(mm) {
  if (typeof mm === 'string') {
    const parts = mm.split('x').map(part => parseFloat(part.trim()).toFixed(2));
    return parts.length > 1 ? parts.join(' x ') : parts[0];
  }
  return parseFloat(mm).toFixed(2);
}
```

## Storage Handling

### Firestore Storage
- Main quotation data stored in `metadata` collection
- Subcollections: `metalItems`, `diamondItems`, `metalSummary`
- Large documents (>1MB) moved to Cloud Storage

### Cloud Storage
- Quotations stored as JSON files in `quotations/` folder
- Metadata document contains `storagePath` and `storedInCloudStorage: true`
- Updates apply to both Firestore and Cloud Storage

## Example Calculation

### Metal Item Example
- Purity: 18KT Gold
- Grams: 10.5
- Rate/Gram: 7448 ₹
- Total Metal: 10.5 × 7448 = 78204 ₹
- Making Charges: 10.5 × 800 = 8400 ₹
- Total: 78204 + 8400 = 86604 ₹

### Diamond Item Example
- Shape: ROUND
- MM: 1.5
- Pieces: 2
- Weight/Piece: 0.5 CT
- Total Weight: 2 × 0.5 = 1.0 CT
- Price/CT: 45000 ₹
- Total: 1.0 × 45000 = 45000 ₹

### Quotation Summary
- Total Metal: 78204 ₹
- Making Charges: 8400 ₹
- Total Diamonds: 45000 ₹
- Grand Total: 78204 + 8400 + 45000 = 131604 ₹

## Automatic Updates

When metal prices change (e.g., 18KT from 7448 to 7500):

1. All quotations using 18KT are updated
2. New Total Metal: 10.5 × 7500 = 78750 ₹
3. New Total: 78750 + 8400 + 45000 = 132150 ₹
4. Changes reflected immediately in search/view without manual editing

When diamond prices change (e.g., ROUND 1.5mm from 45000 to 46000):

1. All quotations using ROUND 1.5mm diamonds are updated
2. New Diamond Total: 1.0 × 46000 = 46000 ₹
3. New Grand Total: 78204 + 8400 + 46000 = 132604 ₹

## Conclusion

The system ensures all quotations remain current with latest pricing through automatic updates. Manual editing is not required - price changes propagate instantly across all affected quotations, maintaining accuracy and consistency in the quotation management process.