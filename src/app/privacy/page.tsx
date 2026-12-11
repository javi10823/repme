import { LegalDoc } from '@/components/repme/LegalDoc';

export default function Privacy() {
  return <LegalDoc doc="privacy" sections={[{ n: 1, l: 4 }, { n: 2, p: 3 }, { n: 3, p: 1 }, { n: 4, l: 5 }, { n: 5, p: 1 }, { n: 6, p: 1 }, { n: 7, p: 1 }]} />;
}
