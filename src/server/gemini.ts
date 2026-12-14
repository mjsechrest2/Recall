import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { RECALL_CATEGORIES } from '../shared/categories.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in server secrets. Configure it in Settings > Secrets to enable AI-assisted parsing and explanations.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ParsedProductDescription {
  productName: string;
  brand: string;
  manufacturer: string;
  modelNumber: string;
  barcode: string;
  serialNumber: string;
  lotNumber: string;
  suggestedCategory: string;
  extractionNotes: string;
}

export async function parseProductDescriptionWithGemini(
  description: string,
): Promise<ParsedProductDescription> {
  const ai = getGeminiClient();
  const validSlugs = RECALL_CATEGORIES.map((c) => c.slug).join(', ');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Extract structured consumer product identification fields from the following user description. Do NOT guess whether the product is recalled or safe. Only extract facts explicitly present or normalize manufacturer names cleanly.\n\nUser description: """${description.slice(0, 1500)}"""`,
    config: {
      systemInstruction: `You are a product identification extraction assistant for Recall Intelligence. Never declare a product recalled or safe. Return empty strings for fields that are not provided. Choose suggestedCategory strictly from: ${validSlugs}.`,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          productName: { type: Type.STRING },
          brand: { type: Type.STRING },
          manufacturer: { type: Type.STRING },
          modelNumber: { type: Type.STRING },
          barcode: { type: Type.STRING },
          serialNumber: { type: Type.STRING },
          lotNumber: { type: Type.STRING },
          suggestedCategory: { type: Type.STRING },
          extractionNotes: { type: Type.STRING },
        },
        required: [
          'productName',
          'brand',
          'manufacturer',
          'modelNumber',
          'barcode',
          'serialNumber',
          'lotNumber',
          'suggestedCategory',
          'extractionNotes',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as Partial<ParsedProductDescription>;
  const validSet = new Set(RECALL_CATEGORIES.map((c) => c.slug));

  return {
    productName: parsed.productName?.trim() ?? '',
    brand: parsed.brand?.trim() ?? '',
    manufacturer: parsed.manufacturer?.trim() ?? '',
    modelNumber: parsed.modelNumber?.trim() ?? '',
    barcode: parsed.barcode?.trim() ?? '',
    serialNumber: parsed.serialNumber?.trim() ?? '',
    lotNumber: parsed.lotNumber?.trim() ?? '',
    suggestedCategory:
      parsed.suggestedCategory && validSet.has(parsed.suggestedCategory)
        ? parsed.suggestedCategory
        : 'other-consumer-products',
    extractionNotes:
      parsed.extractionNotes?.trim() ||
      'AI-extracted fields from description. Review and verify against the physical product label before checking recalls.',
  };
}

export interface PlainLanguageRecallGuide {
  summary: string;
  hazardInPlainTerms: string;
  howToCheckYourItem: string[];
  recommendedSteps: string[];
  extractedIdentifiers: string[];
  disclaimer: string;
}

export async function explainRecallWithGemini(recall: {
  sourceAgency: string;
  recallNumber: string;
  title: string;
  description: string;
  hazardDescription: string;
  remedy: string | null;
  consumerInstructions: string | null;
  manufacturer: string;
}): Promise<PlainLanguageRecallGuide> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Translate this official ${recall.sourceAgency} recall notice (#${recall.recallNumber}) into clear, factual plain language for consumers. Stick strictly to facts stated in the official notice below. Do NOT invent hazards, remedies, or contact numbers.\n\nTitle: ${recall.title}\nManufacturer: ${recall.manufacturer}\nDescription: ${recall.description}\nOfficial Hazard: ${recall.hazardDescription}\nOfficial Remedy: ${recall.remedy ?? 'Not specified'}\nConsumer Instructions: ${recall.consumerInstructions ?? 'Not specified'}`,
    config: {
      systemInstruction:
        'You are a public safety plain-language technical writer. Summarize only what is explicitly stated in the official agency notice. Never speculate or fabricate facts.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          hazardInPlainTerms: { type: Type.STRING },
          howToCheckYourItem: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          extractedIdentifiers: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'summary',
          'hazardInPlainTerms',
          'howToCheckYourItem',
          'recommendedSteps',
          'extractedIdentifiers',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as Partial<PlainLanguageRecallGuide>;

  return {
    summary: parsed.summary?.trim() || recall.title,
    hazardInPlainTerms: parsed.hazardInPlainTerms?.trim() || recall.hazardDescription,
    howToCheckYourItem:
      Array.isArray(parsed.howToCheckYourItem) && parsed.howToCheckYourItem.length > 0
        ? parsed.howToCheckYourItem
        : ['Check the product label for the brand, model number, UPC, or lot code listed in the official notice.'],
    recommendedSteps:
      Array.isArray(parsed.recommendedSteps) && parsed.recommendedSteps.length > 0
        ? parsed.recommendedSteps
        : ['Follow the official agency remedy instructions linked below.'],
    extractedIdentifiers: Array.isArray(parsed.extractedIdentifiers)
      ? parsed.extractedIdentifiers.slice(0, 20)
      : [],
    disclaimer:
      'AI-generated plain-language guide derived solely from the official notice text. Always rely on the originating government agency notice for authoritative legal and safety instructions.',
  };
}
