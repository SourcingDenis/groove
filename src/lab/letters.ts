/**
 * From text to the sounds of speech: which sounds a word is made of, where its stress is and where the voice rests.
 * English is read by the letter-to-sound rules of the US Naval Research Laboratory (Elovitz et al., 1976, public domain),
 * with a list of words the rules get wrong; Ukrainian and Russian are read letter by letter. Pure, tested in Node.
 */

export type SpeechLang = 'en' | 'uk' | 'ru';
export type Cyrillic = 'uk' | 'ru';

/** One sound: `id` is a row of SOUNDS in speech.ts. */
export interface Phone { id: string; /** a soft (palatalized) consonant */ soft?: boolean; stress?: boolean }
export interface Spoken { text: string; phones: Phone[]; /** the rest after the word: 0 none, 1 a comma, 2 the end of a sentence */ rest: 0 | 1 | 2; ask: boolean }

// --- English ---

/**
 * left[letters]right=sounds. In the contexts: # one or more vowels, : any number of consonants, ^ one consonant,
 * . a voiced consonant, % an ending (-er -e -es -ed -ing -ely), + a front vowel (e i y), & a hissing sound,
 * @ a consonant after which a long u has no "y", and a space is the edge of the word.
 */
const RULES = `
A: [A] =AX; [ARE] =AA R; [AR]O=AX R; [AR]#=EH R;^[AS]#=EY S;[A]WA=AX;[AW]=AO; :[ANY]=EH N IY;[A]^+#=EY;#:[ALLY]=AX L IY; [AL]#=AX L;[AGAIN]=AX G EH N;#:[AG]E=IH JH;[A]^+:#=AE; :[A]^+ =EY;[A]^%=EY; [ARR]=AX R;[ARR]=AE R; :[AR] =AA R;[AR] =ER;[AR]=AA R;[AIR]=EH R;[AI]=EY;[AY]=EY;[AU]=AO;#:[AL] =AX L;#:[ALS] =AX L Z;[ALK]=AO K;[AL]^=AO L; :[ABLE]=EY B AX L;[ABLE]=AX B AX L;[ANG]+=EY N JH;[A]=AE
B: [BE]^#=B IH;[BEING]=B IY IH NG; [BOTH] =B OW TH; [BUS]#=B IH Z;[BUIL]=B IH L;[BB]=B;[B]=B
C: [CH]^=K;^E[CH]=K;[CH]=CH; S[CI]#=S AY;[CI]A=SH;[CI]O=SH;[CI]EN=SH;[CK]=K;[COM]%=K AH M;[CC]+=K S;[CC]=K;S[C]+=;[C]+=S;[C]=K
D:#:[DED] =D IH D;.E[D] =D;#:^E[D] =T; [DE]^#=D IH; [DO] =D UW; [DOES]=D AH Z; [DOING]=D UW IH NG; [DOW]=D AW;[DU]A=JH UW;[DD]=D;[D]=D
E:#:[E] =;'^:[E] =; :[E] =IY;#[ED] =D;#:[E]D =;[EV]ER=EH V;[E]^%=IY;[ERI]#=IY R IY;[ERI]=EH R IH;#:[ER]#=ER;[ER]#=EH R;[ER]=ER; [EVEN]=IY V EH N;#:[E]W=;@[EW]=UW;[EW]=Y UW;[E]O=IY;#:&[ES] =IH Z;#:[E]S =;#:[ELY] =L IY;#:[EMENT]=M EH N T;[EFUL]=F UH L;[EE]=IY;[EARN]=ER N; [EAR]^=ER;[EAD]=EH D;#:[EA] =IY AX;[EA]SU=EH;[EA]=IY;[EIGH]=EY;[EI]=IY; [EYE]=AY;[EY]=IY;[EU]=Y UW;[E]=EH
F:[FUL]=F UH L;[FF]=F;[F]=F
G:[GIV]=G IH V; [G]I^=G;[GE]T=G EH;SU[GGES]=G JH EH S;[GG]=G; B#[G]=G;[G]+=JH;[GREAT]=G R EY T;#[GH]=;[G]=G
H: [HAV]=HH AE V; [HERE]=HH IY R; [HOUR]=AW ER;[HOW]=HH AW;[H]#=HH;[H]=
I: [IN]=IH N; [I] =AY;[IN]D=AY N;[IER]=IY ER;#:R[IED]=IY D;[IED] =AY D;[IEN]=IY EH N;[IE]T=AY EH; :[I]%=AY;[I]%=IY;[IE]=IY;[I]^+:#=IH;[IR]#=AY R;[IZ]%=AY Z;[IS]%=AY Z;[I]D%=AY;+^[I]^+=IH;[I]T%=AY;#:^[I]^+=IH;[I]^+=AY;[IR]=ER;[IGH]=AY;[ILD]=AY L D;[IGN] =AY N;[IGN]^=AY N;[IGN]%=AY N;[IQUE]=IY K;[I]=IH
J:[J]=JH
K: [K]N=;[KK]=K;[K]=K
L:[LO]C#=L OW;L[L]=;#:^[L]%=AX L;[LEAD]=L IY D;[L]=L
M:[MOV]=M UW V;[MM]=M;[M]=M
N:E[NG]+=N JH;[NG]R=NG G;[NG]#=NG G;[NGL]%=NG G AX L;[NG]=NG;[NK]=NG K; [NOW] =N AW;[NN]=N;[N]=N
O:[OF] =AX V;[OROUGH]=ER OW;#:[OR] =ER;#:[ORS] =ER Z;[OR]=AO R; [ONE]=W AH N;[OW]=OW; [OVER]=OW V ER;[OV]=AH V;[O]^%=OW;[O]^EN=OW;[O]^I#=OW;[OL]D=OW L;[OUGHT]=AO T;[OUGH]=AH F; [OU]=AW;H[OU]S#=AW;[OUS]=AX S;[OUR]=AO R;[OULD]=UH D;^[OU]^L=AH;[OUP]=UW P;[OU]=AW;[OY]=OY;[OING]=OW IH NG;[OI]=OY;[OOR]=AO R;[OOK]=UH K;[OOD]=UH D;[OO]=UW;[O]E=OW;[O] =OW;[OA]=OW; [ONLY]=OW N L IY; [ONCE]=W AH N S;[ON'T]=OW N T;C[O]N=AA;[O]NG=AO; :^[O]N=AH;I[ON]=AX N;#:[ON] =AX N;#^[ON]=AX N;[O]ST =OW;[OF]^=AO F;[OTHER]=AH DH ER;[OSS] =AO S;#:^[OM]=AH M;[O]=AA
P:[PH]=F;[PEOP]=P IY P;[POW]=P AW;[PUT] =P UH T;[PP]=P;[P]=P
Q:[QUAR]=K W AO R;[QU]=K W;[Q]=K
R: [RE]^#=R IY;[RR]=R;[R]=R
S:[SH]=SH;#[SION]=ZH AX N;[SOME]=S AH M;#[SUR]#=ZH ER;[SUR]#=SH ER;#[SU]#=ZH UW;#[SSU]#=SH UW;#[SED] =Z D;#[S]#=Z;[SAID]=S EH D;^[SION]=SH AX N;[S]S=;.[S] =Z;#:.E[S] =Z;#:^##[S] =Z;#:^#[S] =S;U[S] =S; :#[S] =Z; [SCH]=S K;[S]C+=;#[SM]=Z M;#[SN]'=Z AX N;[S]=S
T: [THE] =DH AX;[TO] =T UW;[THAT] =DH AE T; [THIS] =DH IH S; [THEY]=DH EY; [THERE]=DH EH R;[THER]=DH ER;[THEIR]=DH EH R; [THAN] =DH AE N; [THEM] =DH EH M;[THESE] =DH IY Z; [THEN]=DH EH N;[THROUGH]=TH R UW;[THOSE]=DH OW Z;[THOUGH] =DH OW; [THUS]=DH AH S;[TH]=TH;#:[TED] =T IH D;S[TI]#N=CH;[TI]O=SH;[TI]A=SH;[TIEN]=SH AX N;[TUR]#=CH ER;[TU]A=CH UW; [TWO]=T UW;[TT]=T;[T]=T
U: [UN]I=Y UW N; [UN]=AH N; [UPON]=AX P AO N;@[UR]#=UH R;[UR]#=Y UH R;[UR]=ER;[U]^ =AH;[U]^^=AH;[UY]=AY; G[U]#=;G[U]%=;G[U]#=W;#N[U]=Y UW;@[U]=UW;[U]=Y UW
V:[VIEW]=V Y UW;[V]=V
W: [WERE]=W ER;[WA]S=W AA;[WA]T=W AA;[WHERE]=W EH R;[WHAT]=W AH T;[WHOL]=HH OW L;[WHO]=HH UW;[WH]=W;[WAR]=W AO R;[WOR]^=W ER;[WR]=R;[W]=W
X: [X]=Z;[X]=K S
Y:[YOUNG]=Y AH NG; [YOU]=Y UW; [YES]=Y EH S; [Y]=Y;#:^[Y] =IY;#:^[Y]I=IY; :[Y] =AY; :[Y]#=AY; :[Y]^+:#=IH; :[Y]^#=AY;[Y]=IH
Z:[ZZ]=Z;[Z]=Z
`;

/** Words the rules read wrong, most of them from music. */
const WORDS: Record<string, string> = Object.fromEntries(`
a=AX;an=AX N;and=AE N D;are=AA R;i'm=AY M;you're=Y AO R;your=Y AO R;don't=D OW N T;can't=K AE N T;it's=IH T S;is=IH Z;was=W AH Z;have=HH AE V;give=G IH V;live=L IH V;
with=W IH DH;some=S AH M;come=K AH M;love=L AH V;move=M UW V;groove=G R UW V;grooves=G R UW V Z;groovy=G R UW V IY;grooving=G R UW V IH NG;above=AX B AH V;about=AX B AW T;around=AX R AW N D;
music=M Y UW Z IH K;bass=B EY S;house=HH AW S;techno=T EH K N OW;trance=T R AE N S;disco=D IH S K OW;tempo=T EH M P OW;piano=P IY AE N OW;synth=S IH N TH;synths=S IH N TH S;rhythm=R IH DH AX M;melody=M EH L AX D IY;chorus=K AO R AX S;
sound=S AW N D;sounds=S AW N D Z;machine=M AX SH IY N;machines=M AX SH IY N Z;robot=R OW B AA T;robots=R OW B AA T S;computer=K AX M P Y UW T ER;human=HH Y UW M AX N;body=B AA D IY;people=P IY P AX L;party=P AA R T IY;dance=D AE N S;dancing=D AE N S IH NG;
night=N AY T;tonight=T AX N AY T;light=L AY T;ready=R EH D IY;again=AX G EH N;every=EH V R IY;everybody=EH V R IY B AA D IY;everything=EH V R IY TH IH NG;nothing=N AH TH IH NG;something=S AH M TH IH NG;heart=HH AA R T;world=W ER L D;work=W ER K;
listen=L IH S AX N;feel=F IY L;feeling=F IY L IH NG;down=D AW N;town=T AW N;now=N AW;how=HH AW;crowd=K R AW D;power=P AW ER;slow=S L OW;low=L OW;hello=HH EH L OW;okay=OW K EY;ok=OW K EY;yeah=Y EH;hey=HH EY;oh=OW;baby=B EY B IY;
speech=S P IY CH;text=T EH K S T;voice=V OY S;ableton=EY B AX L T AX N;online=AA N L AY N;loop=L UW P;loops=L UW P S;beat=B IY T;beats=B IY T S;break=B R EY K;steak=S T EY K;great=G R EY T;mouth=M AW TH;open=OW P AX N;
do=D UW;into=IH N T UW;to=T UW;go=G OW;so=S OW;no=N OW;who=HH UW;two=T UW;four=F AO R;eight=EY T;seven=S EH V AX N;eleven=IH L EH V AX N;twelve=T W EH L V;hundred=HH AH N D R AX D;zero=Z IH R OW;gone=G AO N;done=D AH N;none=N AH N;
says=S EH Z;been=B IH N;their=DH EH R;water=W AO T ER;money=M AH N IY;only=OW N L IY;never=N EH V ER;ever=EH V ER;over=OW V ER;very=V EH R IY;other=AH DH ER;another=AX N AH DH ER;mother=M AH DH ER;brother=B R AH DH ER;
away=AX W EY;alone=AX L OW N;alive=AX L AY V;because=B IH K AH Z;before=B IH F AO R;believe=B IH L IY V;beautiful=B Y UW T AX F AX L;control=K AX N T R OW L;electric=IH L EH K T R IH K;electronic=IH L EH K T R AA N IH K;system=S IH S T AX M;
drop=D R AA P;stop=S T AA P;pop=P AA P;rock=R AA K;kick=K IH K;snare=S N EH R;hats=HH AE T S;drum=D R AH M;drums=D R AH M Z;put=P UH T;pull=P UH L;push=P UH SH;full=F UH L;would=W UH D;could=K UH D;should=SH UH D;
video=V IH D IY OW;radio=R EY D IY OW;studio=S T UW D IY OW;stereo=S T EH R IY OW;audio=AO D IY OW;idea=AY D IY AX;ideas=AY D IY AX Z;friday=F R AY D EY;future=F Y UW CH ER;real=R IY L;girl=G ER L;boy=B OY;eyes=AY Z;
magic=M AE JH IH K;planet=P L AE N IH T;silence=S AY L AX N S;echo=EH K OW;space=S P EY S;fire=F AY ER;desire=D IH Z AY ER;higher=HH AY ER;together=T AX G EH DH ER;forever=F ER EH V ER;welcome=W EH L K AX M;remember=R IH M EH M B ER
`.trim().split(/;\s*/).map((w) => w.split('=')));

const LETTERS: Record<string, string> = Object.fromEntries(
  'a=EY;b=B IY;c=S IY;d=D IY;e=IY;f=EH F;g=JH IY;h=EY CH;i=AY;j=JH EY;k=K EY;l=EH L;m=EH M;n=EH N;o=OW;p=P IY;q=K Y UW;r=AA R;s=EH S;t=T IY;u=Y UW;v=V IY;w=D AH B AX L Y UW;x=EH K S;y=W AY;z=Z IY'
    .split(';').map((w) => w.split('=')));

/** Words said in passing: no stress on them. */
const WEAK = new Set('a an the and or of to in on at is it as for from with by are was be can that this i you my your we me he she они и й а в у з с к о на не до за по що як та де це ми ти я ви він то но для что как мы вы он от из'.split(' '));

interface Rule { left: RegExp; letters: string; right: RegExp; out: string[] }
const V = '[AEIOUY]', C = "[B-DF-HJ-NP-TV-XZ]";
const CONTEXT: Record<string, string> = {
  '#': `${V}+`, ':': `${C}*`, '^': C, '.': '[BDVGJLMNRWZ]', '%': '(?:ER|E|ES|ED|ING|ELY)(?![A-Z])', '+': '[EIY]',
  '&': '(?:[SCGZXJ]|CH|SH)', '@': '(?:[TSRDLZNJ]|TH|CH|SH)', ' ': ' ',
};
const context = (s: string) => [...s].map((c) => CONTEXT[c] ?? c).join('');
const rules = new Map<string, Rule[]>();
for (const line of RULES.trim().split('\n')) {
  rules.set(line[0], line.slice(2).split(';').map((r) => {
    const [, left, letters, right, out] = /^(.*)\[(.+)\](.*)=(.*)$/.exec(r)!;
    return { left: new RegExp(`${context(left)}$`), letters, right: new RegExp(`^${context(right)}`), out: out.split(' ').filter(Boolean) };
  }));
}

function byRules(word: string): string[] {
  const s = ` ${word.toUpperCase()} `;
  const out: string[] = [];
  for (let i = 1; i < s.length - 1;) {
    const r = rules.get(s[i])?.find((x) => s.startsWith(x.letters, i) && x.left.test(s.slice(0, i)) && x.right.test(s.slice(i + x.letters.length)));
    if (r) out.push(...r.out);
    i += r ? r.letters.length : 1;
  }
  return out;
}

const VOWELS = new Set('IY IH EH AE AA AH AO UH UW ER AX EY AY OY AW OW a e y i o u yy'.split(' '));
export const isVowel = (id: string) => VOWELS.has(id);

function english(word: string): Phone[] {
  const w = word.toLowerCase().replace(/[’ʼ]/g, "'");
  const plain = w.replace(/[^a-z']/g, '');
  const ids = plain in WORDS ? WORDS[plain].split(' ')
    // DJ, BPM: no vowel to say it with, so it is spelled
    : !/[aeiouy]/.test(plain) || (plain.length === 1 && plain !== 'a') ? [...plain].flatMap((c) => LETTERS[c]?.split(' ') ?? [])
      : byRules(plain);
  const phones: Phone[] = ids.map((id) => ({ id }));
  if (!WEAK.has(plain)) {
    const on = phones.find((p) => isVowel(p.id) && p.id !== 'AX') ?? phones.find((p) => isVowel(p.id));
    if (on) on.stress = true;
  }
  return phones;
}

// --- Ukrainian and Russian ---

const HARD: Record<string, string> = {
  б: 'B', в: 'V', д: 'd', ж: 'ZH', з: 'Z', к: 'K', л: 'L', м: 'M', н: 'N', п: 'P', р: 'RR', с: 'S', т: 't', ф: 'F', х: 'KH', ц: 'TS', ч: 'CH', ш: 'SH', ґ: 'G', й: 'Y',
};
const VOICED: Record<string, string> = { B: 'P', V: 'F', d: 't', ZH: 'SH', Z: 'S', G: 'K' };
const SOFTENS = 'іїяюєёеиь';
const CYR_VOWEL = /[аеиіоуяюєїыэё]/i;

function cyrillic(word: string, lang: Cyrillic): Phone[] {
  // the stress is shown by an accent after the vowel, or by a capital inside a small word: зАмок, замОк
  const inner = word !== word.toUpperCase();
  const chars: { c: string; up: boolean }[] = [];
  for (const c of word.normalize('NFD').replace(/и\u0306/g, 'й').replace(/И\u0306/g, 'Й').replace(/і\u0308/g, 'ї').replace(/І\u0308/g, 'Ї').replace(/е\u0308/g, 'ё').replace(/Е\u0308/g, 'Ё')) {
    if (c === '\u0301') { const last = chars.at(-1); if (last) last.up = true; } else chars.push({ c: c.toLowerCase(), up: false });
    if (inner && chars.length > 1 && c !== c.toLowerCase()) chars.at(-1)!.up = true;
  }
  const letters = chars.map((x) => x.c);
  const vowels = letters.flatMap((c, i) => (CYR_VOWEL.test(c) ? [i] : []));
  // no stress in writing: the last syllable of a word that ends in a consonant, the one before it otherwise
  const guess = CYR_VOWEL.test(letters.at(-1) ?? '') ? vowels.at(-2) ?? vowels.at(-1) : vowels.at(-1);
  const marked = chars.findIndex((x, i) => x.up && vowels.includes(i));
  const yo = letters.indexOf('ё');
  const stress = marked >= 0 ? marked : yo >= 0 ? yo : WEAK.has(letters.join('')) ? -1 : guess;

  const out: Phone[] = [];
  letters.forEach((c, i) => {
    const before = letters[i - 1] ?? '', next = letters[i + 1] ?? '';
    const on = i === stress ? { stress: true } : {};
    if (CYR_VOWEL.test(c)) {
      // я ю є ї: a "y" of their own at the start, after a vowel or a sign; otherwise the consonant before them is soft
      const open = !before || CYR_VOWEL.test(before) || "'’ʼьъ".includes(before);
      const glide = c === 'ї' || (open && ('яюєё'.includes(c) || (c === 'е' && lang === 'ru')));
      if (glide) out.push({ id: 'Y' });
      const sound = { а: 'a', я: 'a', о: 'o', ё: 'o', у: 'u', ю: 'u', е: 'e', є: 'e', э: 'e', і: 'i', ї: 'i', ы: 'yy', и: lang === 'uk' ? 'y' : 'i' }[c]!;
      // ж, ш and ц stay hard in Russian
      const hard = lang === 'ru' && c === 'и' && 'жшц'.includes(before) && before ? 'yy' : sound;
      // an o without stress is an a in Russian
      out.push({ id: lang === 'ru' && c === 'о' && i !== stress ? 'a' : hard, ...on });
      return;
    }
    if (c === 'щ') { out.push(...(lang === 'uk' ? [{ id: 'SH' }, { id: 'CH' }] : [{ id: 'SH', soft: true }])); return; }
    if (c === 'г') { out.push({ id: lang === 'uk' ? 'GH' : 'G', ...(next && 'іиеє'.includes(next) && lang === 'ru' ? { soft: true } : {}) }); return; }
    let id = HARD[c];
    if (!id) return; // a sign
    if (c === 'д' && (next === 'з' || next === 'ж') && lang === 'uk') { out.push({ id: next === 'з' ? 'DZ' : 'JH' }); return; }
    if ((c === 'з' || c === 'ж') && before === 'д' && lang === 'uk') return;
    // в at the end of a syllable is a short u in Ukrainian; Russian voiced consonants go dull at the end of a word
    if (lang === 'uk' && c === 'в' && (!next || !CYR_VOWEL.test(next)) && CYR_VOWEL.test(before)) id = 'W';
    if (lang === 'ru' && VOICED[id] && (!next || (next === 'ь' && i === letters.length - 2)) && letters.length > 1) id = VOICED[id];
    const softer = lang === 'uk' ? SOFTENS.replace(/[еи]/g, '') : SOFTENS.replace('і', '');
    const soft = !!next && softer.includes(next) && !['ZH', 'SH', 'Y', 'W', ...(lang === 'ru' ? ['TS'] : [])].includes(id);
    out.push({ id, ...(soft ? { soft } : {}) });
  });
  return out;
}

// --- numbers ---

const COUNT: Record<SpeechLang, { ones: string[]; tens: string[]; hundreds: string[] }> = {
  en: {
    ones: 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '),
    tens: 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' '),
    hundreds: 'one two three four five six seven eight nine'.split(' ').map((n) => `${n} hundred`),
  },
  uk: {
    ones: 'нуль одИн два три чотИри п’ять шість сім вІсім дЕв’ять дЕсять одинАдцять дванАдцять тринАдцять чотирнАдцять п’ятнАдцять шістнАдцять сімнАдцять вісімнАдцять дев’ятнАдцять'.split(' '),
    tens: 'двАдцять трИдцять сОрок п’ятдесЯт шістдесЯт сімдесЯт вісімдесЯт дев’янОсто'.split(' '),
    hundreds: 'сто двІсті трИста чотИриста п’ятсОт шістсОт сімсОт вісімсОт дев’ятсОт'.split(' '),
  },
  ru: {
    ones: 'ноль одИн два три четЫре пять шесть семь вОсемь дЕвять дЕсять одИннадцать двенАдцать тринАдцать четЫрнадцать пятнАдцать шестнАдцать семнАдцать восемнАдцать девятнАдцать'.split(' '),
    tens: 'двАдцать трИдцать сОрок пятьдесЯт шестьдесЯт сЕмьдесят вОсемьдесят девянОсто'.split(' '),
    hundreds: 'сто двЕсти трИста четЫреста пятьсОт шестьсОт семьсОт восемьсОт девятьсОт'.split(' '),
  },
};
/** Up to 999 as a number, longer ones digit by digit. */
export function numberWords(digits: string, lang: SpeechLang): string[] {
  const { ones, tens, hundreds } = COUNT[lang];
  if (digits.length > 3) return [...digits].map((d) => ones[+d]);
  const n = +digits;
  if (n < 20) return [ones[n]];
  const rest = n % 100;
  return [
    ...(n >= 100 ? hundreds[Math.floor(n / 100) - 1].split(' ') : []),
    ...(rest >= 20 ? [tens[Math.floor(rest / 10) - 2], ...(rest % 10 ? [ones[rest % 10]] : [])] : rest ? [ones[rest]] : []),
  ];
}

// --- the text ---

export const hasCyrillic = (text: string) => /[а-яіїєґё]/i.test(text);
/** Which language Cyrillic text is in, when its letters say so; null when it could be either. */
export function cyrillicOf(text: string): Cyrillic | null {
  const uk = (text.match(/[іїєґ]/gi) ?? []).length, ru = (text.match(/[ыэъё]/gi) ?? []).length;
  return uk === ru ? null : uk > ru ? 'uk' : 'ru';
}

/** The words of a text as sounds. `cyr`: how Cyrillic is read. Marks nothing can say are passed over. */
export function speak(text: string, cyr: Cyrillic): Spoken[] {
  const out: Spoken[] = [];
  const tokens = text.normalize('NFC').match(/[\p{L}\u0301]+(?:['’ʼ-][\p{L}\u0301]+)*|\d+|[.,!?;:…—\n]/gu) ?? [];
  const wordsAround = (i: number) => [...tokens.slice(0, i).reverse(), ...tokens.slice(i)].find((t) => /\p{L}/u.test(t)) ?? '';
  tokens.forEach((t, i) => {
    if (/^[.,!?;:…—\n]$/.test(t)) {
      const last = out.at(-1);
      if (!last) return;
      last.rest = Math.max(last.rest, /[.!?…\n]/.test(t) ? 2 : 1) as 0 | 1 | 2;
      if (t === '?') last.ask = true;
      return;
    }
    const add = (word: string, cyrWord: boolean) => {
      const phones = cyrWord ? cyrillic(word, cyr) : english(word);
      if (phones.length) out.push({ text: word, phones, rest: 0, ask: false });
    };
    if (/^\d/.test(t)) {
      const near = hasCyrillic(wordsAround(i));
      for (const w of numberWords(t, near ? cyr : 'en')) add(w, near);
      return;
    }
    for (const part of t.split('-')) add(part, hasCyrillic(part));
  });
  return out;
}
