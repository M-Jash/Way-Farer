require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { GoogleGenerativeAI, SchemaType } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 8001;

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname)));

// Initialize free Gemini API
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Define strict JSON schema for Gemini
const activitySchema = {
  type: SchemaType.OBJECT,
  properties: {
    description: { type: SchemaType.STRING },
    placeName: { type: SchemaType.STRING },
    lat: { type: SchemaType.NUMBER },
    lng: { type: SchemaType.NUMBER },
  },
  required: ["description", "placeName", "lat", "lng"]
};

const itinerarySchema = {
  type: SchemaType.OBJECT,
  properties: {
    destination: { type: SchemaType.STRING },
    days: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          day: { type: SchemaType.INTEGER },
          title: { type: SchemaType.STRING },
          morning: activitySchema,
          afternoon: activitySchema,
          evening: activitySchema,
        },
        required: ["day", "title", "morning", "afternoon", "evening"]
      }
    }
  },
  required: ["destination", "days"]
};

app.post('/api/generate-itinerary', async (req, res) => {
  try {
    const { destination, days, budget, travelStyle } = req.body || {};
    if (!destination) return res.status(400).json({ error: 'Destination is required' });
    
    const numDays = parseInt(days, 10);
    if (!Number.isFinite(numDays) || numDays < 1 || numDays > 14) return res.status(400).json({ error: 'Days must be 1-14' });

    console.log(`[wayfarer] Generating ${numDays}-day itinerary for ${destination} via Gemini...`);

    const model = genAI.getGenerativeModel({
      model: "gemini-3.6-flash",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: itinerarySchema,
      },
      systemInstruction: "You are Wayfarer, an expert travel concierge. Design realistic itineraries for real destinations. Every activity MUST reference a REAL place. Every activity MUST include ACCURATE latitude/longitude. Do not invent coordinates. Return ONLY valid JSON matching the schema."
    });

    const prompt = `Destination: ${destination}\nTrip length: ${days} day(s)\nBudget style: ${budget}\nTravel style: ${travelStyle}\nProduce a full day-by-day itinerary.`;

    const result = await model.generateContent(prompt);
    const raw = result.response.text();
    
    const itinerary = JSON.parse(raw);
    return res.json(itinerary);
  } catch (err) {
    console.error('[wayfarer] Error:', err);
    return res.status(500).json({ error: 'Failed to generate itinerary', details: err.message });
  }
});

// Fallback routing for SPA
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[wayfarer] Server listening on http://localhost:${PORT}`);
});