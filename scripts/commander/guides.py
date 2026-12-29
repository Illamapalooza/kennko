"""Read the installed Forge library locally for the studio."""
import json, re, sys, zipfile
from pathlib import Path
root = Path(__file__).resolve().parent
def key(name):
    return re.sub('[^a-z0-9]', '', name.lower())
def read(root):
    cards = json.loads((root/'catalog.json').read_text())['cards']
    wanted = {key(c['name']): c['name'] for c in cards}
    archive = root/'../../wall/data/forge/standalone/res/cardsfolder/cardsfolder.zip'
    rules = {}
    with zipfile.ZipFile(archive) as z:
        for path in z.namelist():
            name = wanted.get(key(Path(path).stem))
            if not name:
                continue
            raw = z.read(path).decode('utf-8')
            text = re.findall('^Oracle:(.*)', raw, re.M)
            fields = dict(line.split(':',1) for line in raw.splitlines() if line.startswith(('Name:', 'Types:', 'Loyalty:', 'PT:')))
            if fields.get('Name') == name:
                rules[name] = {'type':fields.get('Types',''), 'loyalty':fields.get('Loyalty',''), 'pt':fields.get('PT','')}
            if name in rules and text:
                rules[name]['text'] = ' • '.join(text).replace('\\n', ' • ').strip()
    return rules
if __name__ == '__main__':
    print(json.dumps(read(Path(sys.argv[1]) if len(sys.argv)>1 else root)))
