export type SwitchKey = 'lights' | 'neon' | 'lamps' | 'decks' | 'shutter';

export interface SwitchDef {
  key: SwitchKey;
  label: string;
}

export const ALL_SWITCHES: SwitchDef[] = [
  { key: 'lights', label: 'Floodlights' },
  { key: 'neon', label: 'Neon sign' },
  { key: 'lamps', label: 'Street lamps' },
  { key: 'decks', label: 'Fresh decks' },
  { key: 'shutter', label: 'Shutter' },
];

export interface NodePhotos {
  base: string;
  lightsOff?: string;
  neonOff?: string;
  lampsOff?: string;
  decksOff?: string;
  shutterClosed?: string;
  lightsOffBoth?: string;
}

export interface PinDef {
  id: string;
  type: 'tag' | 'dot';
  x: number;
  y: number;
  title: string;
  text: string;
  price?: number;
  priceLabel?: string;
  targetNode?: number;
}

export interface NodeDef {
  id: number;
  name: string;
  heading: string;
  paragraph: string;
  isWide: boolean;
  switches: SwitchKey[];
  photos: NodePhotos;
  shutterRect?: [number, number, number, number]; // [x0, y0, x1, y1] in photo UV (top-left origin)
  pins: PinDef[];
}

export interface MinimapWaypoint {
  pos: number;
  x: number;
  y: number;
  heading: number;
}

export interface ClipDef {
  index: number;
  url: string;
  table: number[];
  skipFrames: number[];
}

export const MP4BOX_WORKER_URL =
  'https://unpkg.com/mp4box@0.5.2/dist/mp4box.all.min.js';

export const WIDE_CROP = {
  x0: 0.15,
  x1: 0.85,
  y0: 0.04126,
  y1: 0.95876,
};

export const MINIMAP_CROP = {
  x: 0.133,
  y: 0.065,
  w: 0.734,
  h: 0.87,
};

export const PLAN_PHOTO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044141_ed7bfc65-5954-421a-bc50-8860ff7ae455.png';

export const NODES: NodeDef[] = [
  {
    id: 0,
    name: 'Plan',
    heading: 'The plan',
    paragraph: 'One shutter, four rooms. Pick a room and walk in.',
    isWide: false,
    switches: [],
    photos: {
      base: PLAN_PHOTO_URL,
    },
    pins: [
      { id: 'p0-street', type: 'tag', x: 0.48, y: 0.83, title: 'Street', text: 'Walk to Street', targetNode: 2 },
      { id: 'p0-deck', type: 'tag', x: 0.6, y: 0.57, title: 'Deck wall', text: 'Walk to Deck wall', targetNode: 3 },
      { id: 'p0-bench', type: 'tag', x: 0.34, y: 0.57, title: 'Workbench', text: 'Walk to Workbench', targetNode: 4 },
      { id: 'p0-ramp', type: 'tag', x: 0.37, y: 0.24, title: 'Mini ramp', text: 'Walk to Mini ramp', targetNode: 5 },
      { id: 'p0-bowl', type: 'tag', x: 0.6, y: 0.25, title: 'Bowl', text: 'Walk to Bowl', targetNode: 6 },
    ],
  },
  {
    id: 1,
    name: 'Skate shop',
    heading: 'Skate shop',
    paragraph: 'Roof off, wax on. Flip a switch, or pick a room and walk in.',
    isWide: false,
    switches: ['lights', 'neon', 'lamps', 'decks', 'shutter'],
    shutterRect: [0.325, 0.64, 0.475, 0.815],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043926_7216fe74-91e9-4d1b-8f9a-d693889fe682.f482e543dda363ff133250483009d3388c56644bd115280b905885d9096ceff9.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044145_f1fc9544-ea25-4360-8e44-edd37b434f88.4b2a554d7cc12f397c5812a90dcefc9c795018ee6917a7c6cc60b761eb26660c.png',
      neonOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044145_9de6230c-659b-4203-9916-ff0fa84d3fde.cf58d6acbaf4c9d9f4d1070593e8b3d92d8f5dc506f38c03c9413232ad7825f4.png',
      lampsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044237_b7f1fefb-4145-4bff-a32f-1b93ce5c5502.28510f5c100da932856b817b093dcb74be24f42a8b3a8a4130af55e4bd3d4505.png',
      decksOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044253_a8bfb784-8dd8-49ae-b41b-5ff939049c91.6877027562d1d37a509ef8ced93a46e5051f884a32b377075bee2739c2c6d030.png',
      shutterClosed:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044309_33f44cc1-eecf-4e4b-ab63-f91c37139ae1.7e2feb4176129822728a6e28bdb7baa347ccc18470be061df0e25dd61d579467.png',
      lightsOffBoth:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044537_6a241019-24cb-4b82-a9be-b9003e9bf3b9.c22ffd2db3b7f74be69fed418b92123eec2c5dc179722c4172366a65155c0a0e.png',
    },
    pins: [
      { id: 'p1-street', type: 'tag', x: 0.4, y: 0.8, title: 'Street', text: 'Walk to Street', targetNode: 2 },
      { id: 'p1-deck', type: 'tag', x: 0.545, y: 0.59, title: 'Deck wall', text: 'Walk to Deck wall', targetNode: 3 },
      { id: 'p1-bench', type: 'tag', x: 0.335, y: 0.56, title: 'Workbench', text: 'Walk to Workbench', targetNode: 4 },
      { id: 'p1-ramp', type: 'tag', x: 0.435, y: 0.385, title: 'Mini ramp', text: 'Walk to Mini ramp', targetNode: 5 },
      { id: 'p1-bowl', type: 'tag', x: 0.64, y: 0.46, title: 'Bowl', text: 'Walk to Bowl', targetNode: 6 },
    ],
  },
  {
    id: 2,
    name: 'Street',
    heading: 'Street',
    paragraph: 'Shutter up at ten, lights out when the last one leaves.',
    isWide: true,
    switches: ['lights', 'lamps', 'shutter'],
    shutterRect: [0.295, 0.33, 0.72, 0.835],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043930_555e99a6-f731-4236-844e-769a94edcb08.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044316_a3e4a779-f4ec-4715-adff-bcee3fc39d6a.9b572b1614b464d2aa5c2a241bb08df3deef7b4f4134e0b336f1d5ddbeb7fee5.png',
      lampsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044311_bcb6d24a-3eec-4af3-885f-d5d763e464ca.9f885d024f011a0947c3bc4afdd81580d8b4e144271164b826334ba9579967ad.png',
      shutterClosed:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044314_77e457a1-7a36-4584-aed6-a7159d42005e.b6667f21deb6f736050034d6b1dba8e50ae00e85ef5870b115e5f53a2207494d.png',
      lightsOffBoth:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044552_f66013f6-1c1b-4272-8ab7-ad6a5a223728.e891df83b3929b4b598c978a0483bec27585bec0e799b66a4b24c8eb20fc62f6.png',
    },
    pins: [
      { id: 'p2-deck', type: 'tag', x: 0.5, y: 0.587, title: 'Deck wall', text: 'Walk to Deck wall', targetNode: 3 },
      {
        id: 'p2-hours',
        type: 'dot',
        x: 0.5,
        y: 0.347,
        title: 'Open till late',
        text: 'Tuesday to Sunday, 10:00 to 22:00. Bowl sessions run on the hour.',
      },
      {
        id: 'p2-kerb',
        type: 'dot',
        x: 0.95,
        y: 0.762,
        title: 'Wax the kerb',
        text: 'The bench outside has been ground smooth since 2014. Cone moves on request.',
      },
    ],
  },
  {
    id: 3,
    name: 'Deck wall',
    heading: 'Deck wall',
    paragraph: 'Two hundred decks, one bowl. Tap a dot to build your setup.',
    isWide: true,
    switches: ['lights', 'decks'],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043929_03c8fcb7-2d3e-47a8-b8f2-83e63b4de132.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044313_77db4135-bc13-4987-ad12-05fbd8ee1274.aed97de95cef5b6ff805e217fc5192c93e12e7f95265ab8a52fd141e530ba9ac.png',
      decksOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044340_e0a3208c-52c1-488a-b05a-14fa68695a52.8d220686f443950329c8250d064a9cef118e50cfaa95ec9d04eabd97ee36b948.png',
      lightsOffBoth:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_045159_bc9872cf-9143-40a1-b2c8-8146166cc929.4b2a4003eb9af9d26fb458835aed02feba8311e128d37c975a8e310495f42395.png',
    },
    pins: [
      {
        id: 'p3-drip',
        type: 'dot',
        x: 0.307,
        y: 0.326,
        title: 'Drip deck 8.25',
        text: 'Seven-ply maple, medium concave, printed in small runs.',
        price: 65,
        priceLabel: '€65.00',
      },
      {
        id: 'p3-melt',
        type: 'dot',
        x: 0.543,
        y: 0.331,
        title: 'Melt deck 8.0',
        text: 'A narrower shape for flip tricks, with a steeper kick.',
        price: 60,
        priceLabel: '€60.00',
      },
      {
        id: 'p3-court',
        type: 'dot',
        x: 0.836,
        y: 0.331,
        title: 'Court low',
        text: 'Suede toe, vulcanised sole, built to be worn through.',
        price: 85,
        priceLabel: '€85.00',
      },
      {
        id: 'p3-wheels',
        type: 'dot',
        x: 0.75,
        y: 0.56,
        title: 'Wheels 54 mm',
        text: '99a street wheels. Fast on concrete, kind to coping.',
        price: 38,
        priceLabel: '€38.00',
      },
      {
        id: 'p3-complete',
        type: 'dot',
        x: 0.15,
        y: 0.642,
        title: 'Shop complete',
        text: 'Ready to roll out of the door. Set up on the workbench.',
        price: 120,
        priceLabel: '€120.00',
      },
      { id: 'p3-bench', type: 'tag', x: 0.05, y: 0.391, title: 'Workbench', text: 'Walk to Workbench', targetNode: 4 },
    ],
  },
  {
    id: 4,
    name: 'Workbench',
    heading: 'Workbench',
    paragraph: 'Every board is built here, by hand, while you wait.',
    isWide: true,
    switches: ['lights'],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043928_48ea3e4d-99b9-42dc-950e-ee60c2ce7f3e.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044407_b5ec977b-6f0d-45da-b406-90a9c9620823.e2093093c206f1f231c3eae66fdb13c6283d1a6626463062566609ae43d2970f.png',
    },
    pins: [
      {
        id: 'p4-gripjob',
        type: 'dot',
        x: 0.436,
        y: 0.593,
        title: 'Grip job',
        text: 'Laid flat, filed at the edge, cut clean. Ten minutes, no bubbles.',
      },
      {
        id: 'p4-trucks',
        type: 'dot',
        x: 0.2,
        y: 0.62,
        title: 'Trucks 139',
        text: 'Hollow kingpin, forged baseplate, set to your weight.',
        price: 52,
        priceLabel: '€52.00',
      },
      {
        id: 'p4-bearings',
        type: 'dot',
        x: 0.564,
        y: 0.647,
        title: 'Bearings',
        text: 'Eight sealed steel bearings, cleaned and oiled before they go in.',
        price: 22,
        priceLabel: '€22.00',
      },
      {
        id: 'p4-griptape',
        type: 'dot',
        x: 0.671,
        y: 0.598,
        title: 'Grip tape',
        text: 'One sheet, coarse grit, black.',
        price: 9,
        priceLabel: '€9.00',
      },
      {
        id: 'p4-can',
        type: 'dot',
        x: 0.879,
        y: 0.413,
        title: 'Cold can',
        text: 'From the sticker fridge. One sticker per can, house rule.',
        price: 2.5,
        priceLabel: '€2.50',
      },
      { id: 'p4-ramp', type: 'tag', x: 0.929, y: 0.118, title: 'Mini ramp', text: 'Walk to Mini ramp', targetNode: 5 },
    ],
  },
  {
    id: 5,
    name: 'Mini ramp',
    heading: 'Mini ramp',
    paragraph: 'Four feet of birch ply. Resurfaced every spring.',
    isWide: true,
    switches: ['lights', 'neon'],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043929_31288735-0b00-4550-a684-dfa068b67105.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044409_a988c318-712d-43ad-bbaf-3b2e43419af8.b35371ae390418b623bd39593021bc305a7867a5910eeedc9cd926eb326725da.png',
      neonOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044412_afc3fff6-79e5-4f7d-bd6d-9c903e5cf66e.4a83bb5f1579dbabb7596ca850b90d33a3ccff2f5556d52a4bb3e4227b05f7f2.png',
    },
    pins: [
      {
        id: 'p5-height',
        type: 'dot',
        x: 0.5,
        y: 0.631,
        title: '1.2 m tall',
        text: 'Five metres wide, steel coping on both sides, mellow enough to learn on.',
      },
      {
        id: 'p5-loaners',
        type: 'dot',
        x: -0.007,
        y: 0.587,
        title: 'Loaner boards',
        text: 'Three boards by the wall for anyone who came without one.',
      },
      {
        id: 'p5-helmet',
        type: 'dot',
        x: -0.093,
        y: 0.723,
        title: 'Helmet',
        text: 'Certified, vented and required below sixteen.',
        price: 45,
        priceLabel: '€45.00',
      },
      { id: 'p5-bowl', type: 'tag', x: 0.969, y: 0.565, title: 'Bowl', text: 'Walk to Bowl', targetNode: 6 },
    ],
  },
  {
    id: 6,
    name: 'Bowl',
    heading: 'Bowl',
    paragraph: 'Poured in one go, polished by ten years of wheels.',
    isWide: true,
    switches: ['lights', 'neon'],
    photos: {
      base: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_043931_05dcf0c4-49c8-4cbf-b220-06033080ae1d.png',
      lightsOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044415_d10a129c-c21a-4384-a1b6-fcdebd6f918e.fa5d10fbb519b81b92a64ae37dbe1542a5476c9588d5fdab49741c35b0869071.png',
      neonOff:
        'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044419_9d4a3f99-cf41-4535-ae7d-6f83496a9057.eb5c412d22c1451e8d0e8099c8fa28e3a353356daa83985afda7c7265f511535.png',
    },
    pins: [
      {
        id: 'p6-deep',
        type: 'dot',
        x: 0.5,
        y: 0.718,
        title: '2.4 m deep end',
        text: 'A kidney bowl with a shallow end at 1.5 m and steel coping all the way round.',
      },
      {
        id: 'p6-crown',
        type: 'dot',
        x: 0.5,
        y: 0.347,
        title: 'The crown',
        text: 'Lit whenever the bowl is open. Off means the floor is drying.',
      },
      {
        id: 'p6-pads',
        type: 'dot',
        x: 0.971,
        y: 0.358,
        title: 'Pad set',
        text: 'Knee, elbow and wrist. Sold as a set.',
        price: 55,
        priceLabel: '€55.00',
      },
      {
        id: 'p6-session',
        type: 'dot',
        x: -0.093,
        y: 0.707,
        title: 'Bowl session',
        text: 'One hour in the bowl, twelve skaters at most.',
        price: 8,
        priceLabel: '€8.00',
      },
    ],
  },
];

export const ROOM_CHIPS = [
  { id: 2, label: 'Street' },
  { id: 3, label: 'Deck wall' },
  { id: 4, label: 'Workbench' },
  { id: 5, label: 'Mini ramp' },
  { id: 6, label: 'Bowl' },
];

export const CLIPS: ClipDef[] = [
  {
    index: 0,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044538_571b95b5-498e-4aad-b380-d83f412dcd64.mp4',
    table: [
      0.0, 0.0635, 0.122, 0.1782, 0.2325, 0.2859, 0.3392, 0.3923, 0.4457,
      0.4994, 0.5546, 0.6109, 0.6688, 0.7306, 0.7972, 0.8766, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
  {
    index: 1,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044145_89e57d93-e187-495c-9dac-fd10f01bc2e9.mp4',
    table: [
      0.0, 0.0829, 0.1514, 0.2107, 0.263, 0.3124, 0.3608, 0.4093, 0.4578,
      0.5063, 0.556, 0.6075, 0.6604, 0.7144, 0.7724, 0.8404, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
  {
    index: 2,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044146_b82cb273-2328-4aec-923b-e9c1dd82819f.mp4',
    table: [
      0.0, 0.0569, 0.1114, 0.1638, 0.2148, 0.2652, 0.3155, 0.3661, 0.4182,
      0.4733, 0.5318, 0.5915, 0.6532, 0.718, 0.7877, 0.8682, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
  {
    index: 3,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044147_d02cb97e-0536-4845-af5b-c5cd17193fde.mp4',
    table: [
      0.0, 0.0647, 0.1269, 0.188, 0.2489, 0.3101, 0.3706, 0.4298, 0.4879,
      0.5452, 0.6024, 0.6591, 0.7158, 0.7736, 0.8344, 0.9015, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
  {
    index: 4,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044146_ce0b37f5-d85d-4c7b-b629-f27f77206e37.mp4',
    table: [
      0.0, 0.0644, 0.1223, 0.1775, 0.2315, 0.2848, 0.3374, 0.3893, 0.4405,
      0.491, 0.542, 0.5947, 0.652, 0.7164, 0.7857, 0.8641, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
  {
    index: 5,
    url: 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261221_044145_6f519422-0f9f-4d08-a328-fe78b4c398aa.mp4',
    table: [
      0.0, 0.0666, 0.127, 0.1847, 0.2414, 0.2973, 0.3523, 0.407, 0.4618,
      0.5168, 0.5714, 0.6249, 0.6786, 0.7344, 0.7963, 0.8747, 1.0,
    ],
    skipFrames: [24, 49, 74, 99, 129],
  },
];

export const CLIP_DECODE_ORDER = [1, 2, 3, 4, 5, 0];

export const MINIMAP_PATH: MinimapWaypoint[] = [
  { pos: 1.3, x: 0.48, y: 0.97, heading: 0 },
  { pos: 2.0, x: 0.48, y: 0.9, heading: 0 },
  { pos: 2.5, x: 0.48, y: 0.78, heading: 0 },
  { pos: 3.0, x: 0.58, y: 0.65, heading: 0 },
  { pos: 3.5, x: 0.47, y: 0.61, heading: -70 },
  { pos: 4.0, x: 0.42, y: 0.58, heading: -90 },
  { pos: 4.5, x: 0.4, y: 0.45, heading: -20 },
  { pos: 5.0, x: 0.37, y: 0.36, heading: 0 },
  { pos: 5.5, x: 0.47, y: 0.34, heading: 80 },
  { pos: 6.0, x: 0.6, y: 0.33, heading: 0 },
];
