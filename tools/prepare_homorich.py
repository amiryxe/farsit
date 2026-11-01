"""Build a word-level Persian -> phoneme lexicon from the HomoRich dataset (CC0-1.0).

Source: https://huggingface.co/datasets/MahtaFetrat/HomoRich-G2P-Persian
Usage:  python tools/prepare_homorich.py path/to/train-01.parquet > data/lexicon.tsv
Output: word<TAB>phonemes<TAB>count<TAB>share   (majority pronunciation per word)
"""
import sys, re, collections
import pyarrow.parquet as pq

NORM = str.maketrans({'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'ە': 'ه', 'ے': 'ی',
                      'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا', 'ؤ': 'و', 'ـ': None, 'ٔ': None})
LETTERS = re.compile(r'[^آ-ی\u200c\s]|[؀-؟]')
DIAC = re.compile(r'[\u064B-\u065F\u0670]')

def clean_g(s):
    s = DIAC.sub('', s.translate(NORM))
    s = re.sub(r'[^\u0621-\u063A\u0641-\u064A\u067E\u0686\u0698\u06A9\u06AF\u06CC\u200c ]', ' ', s)
    return [w.strip('\u200c') for w in s.split()]

def clean_p(s):
    return re.sub(r'[^a-zA-Z?\s]', ' ', s).split()

def main(path):
    rows = pq.read_table(path, columns=['Grapheme', 'Phoneme']).to_pylist()
    cnt = collections.defaultdict(collections.Counter)
    for r in rows:
        g, p = clean_g(r['Grapheme'] or ''), clean_p(r['Phoneme'] or '')
        if len(g) != len(p):
            continue
        for a, b in zip(g, p):
            if a:
                cnt[a][b] += 1
    out = sys.stdout
    for word, c in cnt.items():
        # fold ezafe-marked variants (…e / …ye) into the bare form when it exists
        for b in sorted(c, key=len, reverse=True):
            for k in (2, 1):
                bare = b[:-k]
                if b.endswith('ye'[-k:] if k == 1 else 'ye') and bare in c and bare != b:
                    c[bare] += c.pop(b)
                    break
        best, n = c.most_common(1)[0]
        tot = sum(c.values())
        out.write(f'{word}\t{best}\t{tot}\t{n / tot:.3f}\n')

if __name__ == '__main__':
    main(sys.argv[1])
