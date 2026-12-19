import type {
  CostumeVote,
  MemoryCard,
  Participant,
  PartyStoreState,
  PenaltyItem,
  PhotoItem,
  PresetWord,
} from '@/lib/types';

function makeFestiveAvatarSvg(
  initial: string,
  bgHex: string,
  hatHex: string,
  accentHex: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
    <defs>
      <radialGradient id="bg" cx="32%" cy="24%" r="78%">
        <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="${bgHex}"/>
      </radialGradient>
      <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#FFE082"/>
        <stop offset="50%" stop-color="#FBC02D"/>
        <stop offset="100%" stop-color="#B8820E"/>
      </linearGradient>
    </defs>
    <circle cx="64" cy="64" r="62" fill="url(#rim)"/>
    <circle cx="64" cy="64" r="57" fill="${bgHex}"/>
    <circle cx="64" cy="64" r="57" fill="url(#bg)"/>
    <circle cx="64" cy="64" r="51" fill="none" stroke="#FFF8F0" stroke-opacity="0.22" stroke-width="1.2"/>
    <path d="M32 45 C42 18, 78 14, 96 42 C86 35, 76 34, 68 38 C55 34, 42 36, 32 45 Z" fill="${hatHex}"/>
    <circle cx="95" cy="24" r="7.5" fill="#FFFDF9"/>
    <rect x="28" y="40" width="72" height="10.5" rx="5.25" fill="#FFFDF9"/>
    <text x="64" y="93" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="40" fill="#FFFDF9">${initial}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeCostumePosterSvg(
  title: string,
  character: string,
  bgA: string,
  bgB: string,
  tag: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stop-color="${bgA}"/>
        <stop offset="100%" stop-color="${bgB}"/>
      </linearGradient>
      <radialGradient id="spot" cx="50%" cy="34%" r="48%">
        <stop offset="0%" stop-color="#FFE082" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#FBC02D" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="480" height="600" fill="url(#bg)"/>
    <rect width="480" height="600" fill="url(#spot)"/>
    <rect x="18" y="18" width="444" height="564" rx="20" fill="none" stroke="#FBC02D" stroke-opacity="0.72" stroke-width="2"/>
    <rect x="26" y="26" width="428" height="548" rx="14" fill="none" stroke="#FFF8F0" stroke-opacity="0.22" stroke-width="1"/>
    <!-- Decorative Christmas Star & Pine Medallion -->
    <circle cx="240" cy="222" r="96" fill="#FFFDF9" fill-opacity="0.09" stroke="#FBC02D" stroke-opacity="0.55" stroke-width="1.5"/>
    <circle cx="240" cy="222" r="78" fill="#FFFDF9" fill-opacity="0.06"/>
    <path d="M240 132 L254 186 L308 186 L264 218 L280 272 L240 240 L200 272 L216 218 L172 186 L226 186 Z" fill="#FBC02D" fill-opacity="0.92"/>
    <circle cx="240" cy="212" r="22" fill="${bgB}" stroke="#FFFDF9" stroke-width="2.5"/>
    <text x="240" y="220" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="800" font-size="22" fill="#FFFDF9">${title.charAt(0)}</text>
    <!-- Top Editorial Issue Stamp -->
    <rect x="140" y="44" width="200" height="30" rx="15" fill="#FFFDF9" fill-opacity="0.14" stroke="#FBC02D" stroke-opacity="0.5"/>
    <text x="240" y="64" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="12" letter-spacing="2" fill="#FFE082">${tag}</text>
    <!-- Bottom Editorial Placard -->
    <rect x="38" y="388" width="404" height="162" rx="18" fill="#FFFDF9" fill-opacity="0.96"/>
    <rect x="44" y="394" width="392" height="150" rx="13" fill="none" stroke="#B8820E" stroke-opacity="0.35" stroke-width="1"/>
    <text x="240" y="428" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="12" letter-spacing="2.2" fill="#C62828">CHARACTER LOOKBOOK • 2026</text>
    <text x="240" y="472" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="800" font-size="26" fill="#1B5E20">${character}</text>
    <line x1="150" y1="494" x2="330" y2="494" stroke="#FBC02D" stroke-width="2"/>
    <text x="240" y="524" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="18" fill="#5B665D">แต่งโดย ${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeSamplePhotoboothSvg(
  caption: string,
  subtitle: string,
  mode: 'single' | '4cut',
  bgHex: string
): string {
  if (mode === '4cut') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 1080">
      <rect width="440" height="1080" fill="#0F3814"/>
      <rect x="12" y="12" width="416" height="1056" rx="18" fill="#FFFDF9"/>
      <rect x="20" y="20" width="400" height="1040" rx="13" fill="none" stroke="#B8820E" stroke-opacity="0.55" stroke-width="1.5"/>
      <text x="220" y="49" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="13" letter-spacing="3" fill="#C62828">CHRISTMAS STUDIO • 4-CUT</text>
      <rect x="34" y="64" width="372" height="202" rx="10" fill="${bgHex}"/>
      <circle cx="96" cy="112" r="36" fill="#FBC02D" fill-opacity="0.22"/>
      <text x="220" y="172" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="26" fill="#FFFDF9">SHOT 01 • เปิดงาน 2026</text>
      <rect x="34" y="280" width="372" height="202" rx="10" fill="#8F1616"/>
      <circle cx="344" cy="332" r="42" fill="#FFE082" fill-opacity="0.2"/>
      <text x="220" y="388" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="26" fill="#FFFDF9">SHOT 02 • ชูสองนิ้ว</text>
      <rect x="34" y="496" width="372" height="202" rx="10" fill="#1B5E20"/>
      <circle cx="112" cy="640" r="46" fill="#FBC02D" fill-opacity="0.18"/>
      <text x="220" y="604" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="26" fill="#FFFDF9">SHOT 03 • หน้าตลกสุดพลัง</text>
      <rect x="34" y="712" width="372" height="202" rx="10" fill="#254E2A"/>
      <circle cx="320" cy="765" r="38" fill="#E53935" fill-opacity="0.26"/>
      <text x="220" y="820" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="26" fill="#FFFDF9">SHOT 04 • คืนแห่งความทรงจำ</text>
      <line x1="60" y1="946" x2="380" y2="946" stroke="#FBC02D" stroke-width="1.5"/>
      <text x="220" y="984" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="21" fill="#C62828">คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน</text>
      <text x="220" y="1018" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="14" fill="#1B5E20">${caption} — ${subtitle}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 640">
    <rect width="820" height="640" fill="#0F3814"/>
    <rect x="14" y="14" width="792" height="612" rx="20" fill="#FFFDF9"/>
    <rect x="24" y="24" width="772" height="592" rx="14" fill="none" stroke="#B8820E" stroke-opacity="0.55" stroke-width="1.8"/>
    <rect x="44" y="46" width="732" height="444" rx="14" fill="${bgHex}"/>
    <circle cx="150" cy="130" r="80" fill="#FBC02D" fill-opacity="0.22"/>
    <circle cx="670" cy="175" r="105" fill="#FFE082" fill-opacity="0.16"/>
    <circle cx="590" cy="410" r="78" fill="#1B5E20" fill-opacity="0.32"/>
    <rect x="245" y="110" width="330" height="36" rx="18" fill="#FFFDF9" fill-opacity="0.15" stroke="#FBC02D" stroke-opacity="0.6"/>
    <text x="410" y="133" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="13" letter-spacing="3" fill="#FFE082">CHRISTMAS MEMORY NIGHT</text>
    <text x="410" y="285" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="800" font-size="42" fill="#FFFDF9">${caption}</text>
    <text x="410" y="340" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="20" fill="#FFE082">25 DECEMBER 2026 • EDITION 01</text>
    <text x="410" y="544" text-anchor="middle" font-family="Kanit, sans-serif" font-weight="700" font-size="27" fill="#C62828">คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน</text>
    <text x="410" y="580" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="16" fill="#1B5E20">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const PRESET_WORDS: PresetWord[] = [
  // General
  { word: 'ซานต้าคลอส', category: 'general' },
  { word: 'กวางเรนเดียร์', category: 'general' },
  { word: 'ต้นคริสต์มาส', category: 'general' },
  { word: 'มนุษย์หิมะ', category: 'general' },
  { word: 'ถุงเท้าของขวัญ', category: 'general' },
  { word: 'ช็อกโกแลตร้อน', category: 'general' },
  { word: 'คุกกี้ขิง', category: 'general' },
  { word: 'ระฆังทอง', category: 'general' },
  { word: 'ปล่องไฟ', category: 'general' },
  { word: 'ดาวบนยอดต้นไม้', category: 'general' },
  // Funny
  { word: 'หมูกระทะเที่ยงคืน', category: 'funny' },
  { word: 'ซานต้าติดปล่องไฟ', category: 'funny' },
  { word: 'ตื่นสายวันคริสต์มาส', category: 'funny' },
  { word: 'จับได้ของขวัญตัวเอง', category: 'funny' },
  { word: 'ลืมห่อของขวัญ', category: 'funny' },
  { word: 'เป่ายิ้งฉุบแพ้สามรอบ', category: 'funny' },
  { word: 'กินชาบูจนหลับ', category: 'funny' },
  { word: 'ร้องเพลงเพี้ยนสุดซอย', category: 'funny' },
  { word: 'มือถือแบตเหลือ 1%', category: 'funny' },
  { word: 'แมวปัดต้นคริสต์มาสล้ม', category: 'funny' },
  // Inside Jokes
  { word: 'อ้ายมาสี่คน', category: 'inside' },
  { word: 'งบสามร้อยจริงเหรอ', category: 'inside' },
  { word: 'ปิดตาตีหัวพ่อง', category: 'inside' },
  { word: 'แก๊งค์คืนแห่งความทรงจำ', category: 'inside' },
  { word: 'ใครขโมยหมูสามชั้น', category: 'inside' },
  { word: 'เปิดเพลงดังกว่าเพื่อนบ้าน', category: 'inside' },
  { word: 'สัญญาว่าจะไม่เมา', category: 'inside' },
  { word: 'ถ่ายสี่ช็อตหน้าไม่ซ้ำ', category: 'inside' },
  { word: 'พี่เจมส์เลี้ยงน้ำ', category: 'inside' },
  { word: 'เจอกันอีกทีปีหน้า', category: 'inside' },
];

export const DEFAULT_PENALTIES: PenaltyItem[] = [
  { id: 'pen-1', label: 'เต้น Jingle Bells 15 วิ', color: '#C62828' },
  { id: 'pen-2', label: 'ร้องเพลงท่อนฮุคเสียงเป็ด', color: '#1B5E20' },
  { id: 'pen-3', label: 'ทำหน้าตลกให้เพื่อนถ่ายรูป', color: '#E69F00' },
  { id: 'pen-4', label: 'ดื่มน้ำมะนาวเพียว 1 ช็อต', color: '#AD1457' },
  { id: 'pen-5', label: 'พูดชมเพื่อนข้างขวา 3 ข้อ', color: '#2E7D32' },
  { id: 'pen-6', label: 'เลียนแบบท่าซานต้าแจกของ', color: '#B71C1C' },
];

export function createSeedParticipants(): Participant[] {
  return [
    {
      id: 'arm',
      name: 'อาร์ม',
      avatarUrl: makeFestiveAvatarSvg('อ', '#1B5E20', '#C62828', '#FBC02D'),
      costumeName: 'โกโจ ซาโตรุ (เวอร์ชันซานต้า)',
      costumePhotoUrl: makeCostumePosterSvg(
        'อาร์ม',
        'โกโจ ซาโตรุ ซานต้า',
        '#1B5E20',
        '#0C2B10',
        'ANIME • NO. 01'
      ),
      hasVotedCostume: true,
    },
    {
      id: 'james',
      name: 'พี่เจมส์',
      avatarUrl: makeFestiveAvatarSvg('จ', '#C62828', '#1B5E20', '#FBC02D'),
      costumeName: 'ลูฟี่ หมวกฟางคริสต์มาส',
      costumePhotoUrl: makeCostumePosterSvg(
        'พี่เจมส์',
        'ลูฟี่ หมวกฟาง',
        '#C62828',
        '#6E1010',
        'ADVENTURE • NO. 02'
      ),
      hasVotedCostume: true,
    },
    {
      id: 'mint',
      name: 'มิ้นท์',
      avatarUrl: makeFestiveAvatarSvg('ม', '#2E7D32', '#C62828', '#FFF8F0'),
      costumeName: 'อาเนีย ฟอร์เจอร์',
      costumePhotoUrl: makeCostumePosterSvg(
        'มิ้นท์',
        'อาเนีย ฟอร์เจอร์',
        '#AD1457',
        '#4C0624',
        'SPY FAMILY • NO. 03'
      ),
      hasVotedCostume: true,
    },
    {
      id: 'kong',
      name: 'ก้อง',
      avatarUrl: makeFestiveAvatarSvg('ก', '#8E1919', '#FBC02D', '#C62828'),
      costumeName: 'สไปเดอร์แมน ใส่เสื้อกันหนาว',
      costumePhotoUrl: makeCostumePosterSvg(
        'ก้อง',
        'สไปเดอร์แมนหน้าหนาว',
        '#1565C0',
        '#0A2856',
        'HERO • NO. 04'
      ),
      hasVotedCostume: false,
    },
    {
      id: 'prae',
      name: 'แพร',
      avatarUrl: makeFestiveAvatarSvg('พ', '#B27C00', '#C62828', '#FBC02D'),
      costumeName: 'เอลซ่า แห่งเมืองหิมะ',
      costumePhotoUrl: makeCostumePosterSvg(
        'แพร',
        'เอลซ่า เมืองหิมะ',
        '#00838F',
        '#00363F',
        'WINTER • NO. 05'
      ),
      hasVotedCostume: false,
    },
    {
      id: 'tae',
      name: 'เต้',
      avatarUrl: makeFestiveAvatarSvg('ต', '#103B14', '#C62828', '#2E7D32'),
      costumeName: 'โดราเอมอน ถือถุงของขวัญ',
      costumePhotoUrl: makeCostumePosterSvg(
        'เต้',
        'โดราเอมอนซานต้า',
        '#0277BD',
        '#013758',
        'CLASSIC • NO. 06'
      ),
      hasVotedCostume: false,
    },
  ];
}

export function createSeedCostumeVotes(): CostumeVote[] {
  return [
    // อาร์ม voted (including self-vote allowed!)
    { voterId: 'arm', targetId: 'arm', stars: 4 },
    { voterId: 'arm', targetId: 'james', stars: 5 },
    { voterId: 'arm', targetId: 'mint', stars: 5 },
    { voterId: 'arm', targetId: 'kong', stars: 4 },
    { voterId: 'arm', targetId: 'prae', stars: 5 },
    { voterId: 'arm', targetId: 'tae', stars: 4 },
    // พี่เจมส์ voted
    { voterId: 'james', targetId: 'arm', stars: 5 },
    { voterId: 'james', targetId: 'james', stars: 4 },
    { voterId: 'james', targetId: 'mint', stars: 5 },
    { voterId: 'james', targetId: 'kong', stars: 3 },
    { voterId: 'james', targetId: 'prae', stars: 4 },
    { voterId: 'james', targetId: 'tae', stars: 5 },
    // มิ้นท์ voted
    { voterId: 'mint', targetId: 'arm', stars: 4 },
    { voterId: 'mint', targetId: 'james', stars: 4 },
    { voterId: 'mint', targetId: 'mint', stars: 5 },
    { voterId: 'mint', targetId: 'kong', stars: 4 },
    { voterId: 'mint', targetId: 'prae', stars: 5 },
    { voterId: 'mint', targetId: 'tae', stars: 4 },
  ];
}

export function createSeedPhotos(): PhotoItem[] {
  return [
    {
      id: 'photo-seed-1',
      uploaderId: 'arm',
      mode: 'single',
      imageUrl: makeSamplePhotoboothSvg(
        'เปิดงานคริสต์มาส 2026!',
        'ถ่ายโดย อาร์ม',
        'single',
        '#8E1919'
      ),
      showOnTv: true,
      createdAt: '2026-12-25T19:15:00.000Z',
    },
    {
      id: 'photo-seed-2',
      uploaderId: 'mint',
      mode: '4cut',
      imageUrl: makeSamplePhotoboothSvg(
        'แก๊งค์สาวสวย + อาเนีย',
        'ถ่ายโดย มิ้นท์',
        '4cut',
        '#103B14'
      ),
      showOnTv: true,
      createdAt: '2026-12-25T19:22:00.000Z',
    },
  ];
}

export function createSeedMemories(photos: PhotoItem[]): MemoryCard[] {
  return [
    {
      id: 'mem-seed-1',
      authorId: 'arm',
      authorName: 'อาร์ม',
      message:
        'ขอบคุณทุกคนมากที่มารวมตัวกันครบในปีนี้ ถึงงานจะยุ่งแค่ไหน แต่พอได้มานั่งหัวเราะด้วยกันคืนนี้คือหายเหนื่อยเลย ขอให้ปี 2027 ใจดีกับพวกเราทุกคนนะ!',
      photoId: photos[0]?.id,
      isShown: true,
      createdAt: '2026-12-25T20:10:00.000Z',
    },
    {
      id: 'mem-seed-2',
      authorId: 'james',
      authorName: 'พี่เจมส์',
      message:
        'ดีใจที่ได้จัดปาร์ตี้คืนแห่งความทรงจำกับแก๊งค์อ้ายมาสี่คนอีกปี หวังว่าของขวัญงบ 300 บาทที่ตั้งใจเลือกจะเอาไปใช้ได้จริงทุกวันนะทุกคน ฮ่าๆ',
      isShown: false,
      createdAt: '2026-12-25T20:14:00.000Z',
    },
    {
      id: 'mem-seed-3',
      authorId: 'mint',
      authorName: 'มิ้นท์',
      message:
        'ปีนี้มีเรื่องให้ลุ้นเยอะมาก แต่มีพวกแกอยู่ข้างๆ ตลอดเลย ขอบคุณที่คอยรับฟังและเป็นเซฟโซนให้กันเสมอนะ รักแก๊งค์นี้ที่สุด 🎄❤️',
      photoId: photos[1]?.id,
      isShown: false,
      createdAt: '2026-12-25T20:18:00.000Z',
    },
  ];
}

export function createInitialPartyState(): PartyStoreState {
  const participants = createSeedParticipants();
  const photos = createSeedPhotos();
  const memories = createSeedMemories(photos);

  // Deterministic initial derangement (no self-draw) so first load is clean & consistent
  const giftPairs = [
    { boxNumber: 1, giverId: 'arm', receiverId: 'mint', isOpened: false },
    { boxNumber: 2, giverId: 'james', receiverId: 'tae', isOpened: false },
    { boxNumber: 3, giverId: 'mint', receiverId: 'prae', isOpened: false },
    { boxNumber: 4, giverId: 'kong', receiverId: 'arm', isOpened: false },
    { boxNumber: 5, giverId: 'prae', receiverId: 'james', isOpened: false },
    { boxNumber: 6, giverId: 'tae', receiverId: 'kong', isOpened: false },
  ];

  return {
    revision: 1,
    updatedAt: Date.now(),
    participants,
    costumeVotes: createSeedCostumeVotes(),
    giftPairs,
    photos,
    memories,
    room: {
      currentScene: 'lobby',
      costumeRevealed: false,
      activeGame: 'headbanz',
      activeWord: 'อ้ายมาสี่คน',
      usedWords: ['อ้ายมาสี่คน'],
      wordCategory: 'all',
      roundSeconds: 60,
      timerEndAt: null,
      timerRemainingPaused: null,
      customWords: ['หมูกรอบในตำนาน', 'ซานต้าส่งแกร็บ'],
      blindHitMatch: {
        playerAId: 'arm',
        playerBId: 'kong',
        loserId: null,
      },
      penalties: DEFAULT_PENALTIES,
      wheel: {
        targetLoserId: null,
        spinning: false,
        spinNonce: 0,
        targetIndex: null,
        lastResultLabel: null,
      },
      activeGiftIndex: null,
      giftSpinNonce: 0,
      activeMemoryId: memories[0]?.id ?? null,
      spotlightPhotoId: photos[0]?.id ?? null,
      bgmVolume: 0.65,
      sfxVolume: 0.85,
      bgmEnabled: false,
      bgmLoop: true,
      hostAudioOutputsBgm: false,
    },
    lastAudioCue: null,
  };
}
