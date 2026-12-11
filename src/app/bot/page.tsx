import { LegalDoc } from '@/components/repme/LegalDoc';

/** Public page linked from the page reader's User-Agent (RepMeBot/1.0 (+…/bot)): who the bot is, what it reads, how to block it. */
export default function Bot() {
  return <LegalDoc doc="bot" sections={[{ n: 1, p: 1 }, { n: 2, l: 4 }, { n: 3, p: 1 }, { n: 4, p: 1 }]} />;
}
