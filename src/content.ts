export type ScreenMode = 'arb' | 'kya' | 'shopilot' | 'marg' | 'notyet';

export interface Project {
  id: ScreenMode;
  name: string;
  event: string;
  pitch: string;
  body: string[];
  stats: { value: string; label: string }[];
  stack: string[];
  links: { label: string; href: string }[];
}

export const projects: Project[] = [
  {
    id: 'arb',
    name: 'ArbPercept',
    event: 'Optiver Perceptron 2026 · Problem 6',
    pitch: 'Predicts whether a crypto price gap will still be there when your order lands.',
    body: [
      'It measures how fast price gaps between Bybit, Binance and OKX close, and estimates whether each gap will outlast a given latency. Then it acts on a fast check, waits for a slower model, or skips the trade.',
      'A six-feature logistic model screens each gap in 1.5 µs. Cases it can\'t decide go to a gradient-boosted model on Kalman, OU half-life and order-flow features, calibrated with isotonic regression and compiled to a Numba tree walker.',
      'The replay engine injects latency and models IOC legs, fees, partial-fill leg risk and an inventory cap. A lookahead test cuts the raw feeds at every decision point and checks that no decision changes, so no future data leaks in. With optimistic fills, seven of nine coins have a P&L interval above zero. With conservative fills, all nine sit at about break-even.',
    ],
    stats: [
      { value: '6.4 µs', label: 'second-stage inference' },
      { value: '289', label: 'days of market data' },
      { value: '10 ms', label: 'live order-book recorder' },
    ],
    stack: ['Python', 'Numba', 'gradient boosting', 'Kalman / OU', 'pytest + CI', 'systemd'],
    links: [{ label: 'Code', href: 'https://github.com/mqhnish/arbpercept' }],
  },
  {
    id: 'kya',
    name: 'KYA',
    event: 'Know Your Agent · Perfios at Techfest 2026 · top 20 finalist',
    pitch: 'Tells a bank whether a person, a script or an AI agent is driving the session.',
    body: [
      'It reads one banking session and works out who is in control, then checks any signed payment permission the agent carries. The answer is a trust score and one of four actions: allow, ask for another verification step, hold or block.',
      'Two LightGBM models do the scoring, the first for who is driving and the second for fraud. The action is the one with the lowest expected cost, and every decision comes with its reasons.',
      'The scores here come from 2,093 test sessions. We chose the final model after seeing results on that same split, so they still need an independent check. Built with my team, Tokenisers.',
    ],
    stats: [
      { value: '0.902', label: 'macro-F1, against 0.688 for rules' },
      { value: '1.52 ms', label: 'p95 scoring time' },
      { value: '100%', label: 'of decisions come with reasons' },
    ],
    stack: ['Python', 'LightGBM', 'calibration', 'SHAP', 'FastAPI'],
    links: [{ label: 'Code', href: 'https://github.com/mqhnish/KYA-Submission' }],
  },
  {
    id: 'shopilot',
    name: 'Shopilot',
    event: 'TikTok TechJam 2026 · team lead of 5',
    pitch: 'A shopping agent that asks whichever question narrows the search fastest.',
    body: [
      'It finds one hidden product in a catalog of 50,000 in a few turns. Every turn it decides whether to recommend or ask one more question, and chooses that question by expected information gain.',
      'Three retrieval methods (exact phrase, BM25 and TF-IDF) are blended, with different weights for each kind of request. It uses only the Python standard library: no LLM calls, no network, 39 ms a session.',
    ],
    stats: [
      { value: '1.000', label: 'hit rate@10 over 200 sessions' },
      { value: '2.83', label: 'average turns, 10 allowed' },
      { value: '8.9×', label: 'the official baseline score' },
    ],
    stack: ['Python stdlib', 'BM25', 'TF-IDF', 'information gain', '261 tests'],
    links: [
      { label: 'Code', href: 'https://github.com/mqhnish/shopilot' },
      { label: 'Demo video', href: 'https://youtu.be/fH-m0v7ZjKM' },
    ],
  },
  {
    id: 'marg',
    name: 'Marg',
    event: 'BharatCode Build League 2026 · open source',
    pitch: 'Reads a repo and writes an onboarding guide for new developers.',
    body: [
      'It runs from the command line and writes an ONBOARDING.md that covers how to run the project, the architecture, one real request traced end to end, good first tasks and a glossary.',
      'The model gets read-only tools, a step budget and a strict format. Every file and line number it cites is compared with the code it was shown. On the Express codebase, it also caught a wrong return type in the project’s own JSDoc.',
    ],
    stats: [
      { value: '108/108', label: 'citations verified' },
      { value: '12', label: 'Indian languages it writes in' },
      { value: '0', label: 'dependencies' },
    ],
    stack: ['Python', 'LLM tool use', 'sandboxing', 'citation checks'],
    links: [{ label: 'Code', href: 'https://github.com/mqhnish/marg' }],
  },
  {
    id: 'notyet',
    name: 'Not Yet',
    event: 'Side project',
    pitch: 'The laziest schedule that still hits every deadline.',
    body: [
      'Paste in a messy to-do list. Gemma 4 reads it, then Python works out the dates and schedules each task as late as it safely can, within the hours you are willing to work.',
      'Then it tells you how long you can do nothing. Every task has to quote the words it came from, so a task the model made up gets flagged. The accuracy figures are from the three sample lists I built it against.',
    ],
    stats: [
      { value: '98/98', label: 'deadlines right, vs 63 with Gemma alone' },
      { value: '108/110', label: 'tasks found' },
      { value: '300', label: 'random schedules verified by brute force' },
    ],
    stack: ['Python', 'Gemma 4', 'backward scheduling', 'fact checks'],
    links: [
      { label: 'Live demo', href: 'https://not-yet-uomu.onrender.com' },
      { label: 'Code', href: 'https://github.com/mqhnish/not-yet' },
    ],
  },
];

// order matters: main.ts pairs each item with a drawing by position
export const more = [
  { name: 'Anvil', meta: 'TrueFoundry Forge-a-thon, Techfest · team lead', text: 'A coding agent inside VS Code. It finds the files a task needs, shows why it picked each one, and writes nothing until you accept the change hunk by hunk.', href: 'https://github.com/mqhnish/anvil' },
  { name: 'Shikayat Saathi', meta: 'Campus to Cloud, AWS at Techfest · team lead', text: 'Describe a problem in your own language and get the right authority, a finished complaint letter and where to file it.', href: 'https://github.com/mqhnish/shikayat-saathi' },
  { name: 'Shopping Sessions', meta: 'Builders Buildathon · Databricks track', text: 'Turns raw shop logs into sessions and credits them to ad clicks. A multithreaded C extension does the heavy work.', href: 'https://github.com/mqhnish/shopping-sessions' },
  { name: 'YieldGPT', meta: 'Tencent Cloud AI Hackathon SG · team of 3', text: 'A company assistant that searches Confluence, Jira, Slack and Drive, and only answers from documents you are allowed to open. I designed the connectors and the permissions layer.', href: 'https://github.com/mqhnish/YieldGPT' },
  { name: 'Dysland', meta: 'Personal · macOS, Swift', text: 'Turns the MacBook notch into a live island for music, lyrics and timers. Modified from the open-source Boring Notch.', href: 'https://github.com/mqhnish/dysland' },
  { name: 'weather-forecast-ml', meta: 'IIT Bombay Techfest · top 20', text: 'A random forest on 116k observations, R² 0.97 for temperature.', href: 'https://github.com/mqhnish/weather-forecast-ml' },
  { name: 'multimodal-toxic-detector', meta: 'Personal', text: 'Separate text, image and audio classifiers whose outputs are combined at the end (late fusion).', href: 'https://github.com/mqhnish/multimodal-toxic-detector' },
  { name: 'BiasGuard', meta: 'NYAS Junior Academy · research lead', text: 'Bias detection and mitigation for large AI systems. I led the research direction and presented it internationally.' },
  { name: 'orbital-mechanics', meta: 'Personal', text: 'Simulations of delta-v manoeuvres and orbit transfers around the Earth and Moon.', href: 'https://github.com/mqhnish/orbital-mechanics-simulations' },
  { name: 'Extinction 101', meta: 'Deep Learning Week · workshop', text: 'A workshop that teaches machine learning by predicting whether an asteroid impact would cause a mass extinction.' },
  { name: 'Vyoma and SolarGrid', meta: 'NYAS Junior Academy · co-author', text: 'Co-authored a survival guide for a Mars settlement, and a solar-energy optimisation study.' },
];

export const experience = [
  { role: 'Analyst, FinTech Catalyst', org: 'NTU Quant Finance Academy', when: '2026 – now' },
  { role: 'Academics subcommittee', org: 'Deep Learning Week, MLDA @ NTU', when: '2026 – now' },
  { role: 'Student Researcher', org: 'New York Academy of Sciences', when: '2024 – now' },
  { role: 'Business Analyst', org: 'NTU Management Consulting Club', when: '2026' },
  { role: 'Analyst', org: 'Nanyang Student Investment Fund', when: '2026' },
  { role: 'Technical Intern', org: 'Babuda Energy', when: '2025' },
  { role: 'Technical Intern', org: 'Karandikar Laboratories', when: '2024' },
];

export const awards = [
  { role: 'Finalist, top 20 in bracket', org: 'Jane Street × IIT Bombay Quantitative Code Conflux', when: '2026' },
  { role: 'Top 20 finalist', org: 'Perfios × IIT Bombay Techfest, Agentic AI in BFSI', when: '2026' },
  { role: '3rd place, Mini Case Competition', org: 'NTU MCC', when: '2026' },
  { role: 'Bronze', org: "Queen's Commonwealth Essay Competition", when: '2025' },
  { role: 'District #1 in Class 10 and 12', org: 'Board exams · SAT 1540', when: '' },
  { role: '1st place', org: 'AFS West Zone English Debate', when: '' },
];

/** The interests in the "who I am" section, each with where it actually shows up. */
export const watchlist = [
  { sym: 'QUANT', name: 'Quant trading', where: ['ArbPercept, Optiver Perceptron', 'FinTech Catalyst, NTU QFA', 'Jane Street QCC finalist, IIT Bombay'] },
  { sym: 'FIN', name: 'Finance', where: ['Analyst, Nanyang Student Investment Fund', 'KYA, fraud scoring for banks'] },
  { sym: 'CNSLT', name: 'Consulting', where: ['Business Analyst, NTU MCC', '3rd place, MCC Mini Case Competition'] },
  { sym: 'STRTP', name: 'Startups', where: ['Not Yet, live side project', 'YieldGPT, built for Aspire’s hackathon case'] },
  { sym: 'ML', name: 'Machine learning', where: ['KYA, Perfios at Techfest', 'Deep Learning Week subcommittee', 'BiasGuard research'] },
  { sym: 'AI', name: 'AI agents', where: ['Anvil', 'Marg', 'Shopilot'] },
];
