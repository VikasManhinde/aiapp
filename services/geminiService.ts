
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateGameJoke = async (words: string[]) => {
  const prompt = `You are a witty, mysterious game show host. 
  The players have submitted these words: ${words.join(', ')}.
  Create one short, hilarious, and clean sentence or joke using these words. 
  Focus on the absurdity of combining them. Keep it under 100 characters.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        temperature: 0.9,
      }
    });
    return response.text || "Something incredibly funny just happened, but words fail me.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "The universe collapsed under the weight of these words!";
  }
};

export const getWinnerExplanation = async (winnerName: string, winnerWord: string, otherWords: string[]) => {
  const prompt = `You are the mysterious Judge of the Paradox Lab. 
  The winner is ${winnerName} who submitted the word "${winnerWord}".
  Other words were: ${otherWords.join(', ')}.
  Explain why they won in a serious, slightly vague, and pseudo-scientific way (e.g., mention 'vowel resonance', 'atomic weight of irony', or 'quantum destiny'). 
  Keep it playful and mysterious. Max 2 sentences.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        temperature: 0.7,
      }
    });
    return response.text || "The resonance was simply undeniable.";
  } catch (error) {
    return "Calculations indicate a perfect sync with the cosmos.";
  }
};

export const getReactionReply = async (playerIsWinner: boolean) => {
  const prompt = playerIsWinner 
    ? "Someone said they should have won, but they already did! Give a cryptic, proud confirmation."
    : "A player is questioning why they didn't win. Give a vague, slightly silly pseudo-scientific reason why the outcome was 'perfectly balanced' as it is.";
  
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        maxOutputTokens: 60,
      }
    });
    return response.text || "The balance remains absolute.";
  } catch (error) {
    return "The Paradox Protocol is currently recalculating.";
  }
};
