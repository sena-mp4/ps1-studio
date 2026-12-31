import 'dotenv/config';

async function main() {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    console.error('ELEVENLABS_API_KEY is missing. Add it to .env (see .env.example).');
    process.exit(1);
  }

  const res = await fetch('https://api.elevenlabs.io/v1/voices', {
    headers: { 'xi-api-key': apiKey },
  });
  if (!res.ok) {
    console.error(`ElevenLabs API error (${res.status}). Check your API key.`);
    process.exit(1);
  }

  const data = await res.json();
  const voices = Array.isArray(data?.voices) ? data.voices : [];
  console.log(`Found ${voices.length} voice(s):\n`);
  for (const v of voices) {
    console.log(`- ${v.name} (${v.category ?? 'custom'}): ${v.voice_id}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
