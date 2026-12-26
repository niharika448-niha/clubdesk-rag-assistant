import { ask } from '../lib/rag.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST.' });
  }

  let question;
  try {
    question = req.body?.question;
  } catch {
    return res.status(400).json({ error: 'Invalid JSON.' });
  }
  if (typeof question !== 'string' || !question.trim() || question.length > 500) {
    return res.status(400).json({ error: 'Send a question of 1 to 500 characters.' });
  }

  try {
    return res.status(200).json(await ask(question.trim()));
  } catch (error) {
    console.error(error);
    if (error.status === 429) {
      return res.status(429).json({ error: 'The free AI quota is used up for now. Please wait a minute and try again.' });
    }
    return res.status(502).json({ error: 'The AI service failed. Please try again. (Details are in the server logs.)' });
  }
}
