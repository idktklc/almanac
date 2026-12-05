import type { CheckIntervalHours, ScrollDwellMs } from '../types';

export const COVER_IMAGE_PATH = '/src/assets/images/almanac_cover_desk_1796442655933.jpg';

export const CATEGORY_COVER_IMAGES = {
  tech: '/src/assets/images/cover_tech_hackathon_1796444849673.jpg',
  arts: '/src/assets/images/cover_design_arts_1796444850474.jpg',
  research: '/src/assets/images/cover_fellowship_research_1796444851728.jpg',
  workshops: '/src/assets/images/cover_workshops_talks_1796444852111.jpg',
  career: '/src/assets/images/cover_career_business_1796444854192.jpg',
  community: '/src/assets/images/cover_community_local_1796444853822.jpg',
} as const;

export function getCategoryCoverImage(category: string): string {
  const lower = (category || '').toLowerCase();
  if (/hack|tech|engineer|ai|data|code|robot|dev|comp|cyber|cloud|software/.test(lower)) {
    return CATEGORY_COVER_IMAGES.tech;
  }
  if (/art|design|exhibit|museum|culture|film|music|theatre|fashion|photo|architect/.test(lower)) {
    return CATEGORY_COVER_IMAGES.arts;
  }
  if (/fellow|grant|scholar|research|academ|science|university|phd|lab|policy/.test(lower)) {
    return CATEGORY_COVER_IMAGES.research;
  }
  if (/workshop|talk|seminar|lecture|panel|summit|conference|symposium|class|learn/.test(lower)) {
    return CATEGORY_COVER_IMAGES.workshops;
  }
  if (/career|network|business|startup|founder|venture|finance|intern|job|leader/.test(lower)) {
    return CATEGORY_COVER_IMAGES.career;
  }
  return CATEGORY_COVER_IMAGES.community;
}

export const STANDARD_CATEGORIES = [
  'Tech & Engineering',
  'AI & Data',
  'Design & Culture',
  'Fellowships & Grants',
  'Career & Networking',
  'Workshops & Talks',
  'Research & Academia',
  'Business & Startups',
  'Hackathons & Competitions',
  'Arts & Exhibitions',
  'Local & Community',
  'Other',
] as const;

export const CHECK_INTERVAL_OPTIONS: Array<{ value: CheckIntervalHours; label: string; shortLabel: string }> = [
  { value: 6, label: 'Every 6 hours', shortLabel: '6h' },
  { value: 12, label: 'Every 12 hours', shortLabel: '12h' },
  { value: 24, label: 'Daily (24 hours)', shortLabel: '24h' },
  { value: 0, label: 'Manual only', shortLabel: 'Manual' },
];

export const SCROLL_DWELL_OPTIONS: Array<{
  value: ScrollDwellMs;
  label: string;
  description: string;
}> = [
  {
    value: 400,
    label: 'Fast (0.4s)',
    description: 'Marks items seen shortly after entering and leaving the viewport.',
  },
  {
    value: 700,
    label: 'Standard (0.7s)',
    description: 'Balanced pace that avoids dismissing rows during quick jumps.',
  },
  {
    value: 1200,
    label: 'Careful (1.2s)',
    description: 'Only marks items seen after a brief reading pause.',
  },
];

export interface StarterSource {
  name: string;
  url: string;
  domain: string;
  defaultCategory: string;
  description: string;
}

export const STARTER_SOURCES: StarterSource[] = [
  {
    name: 'Devpost Hackathons',
    url: 'https://devpost.com/hackathons',
    domain: 'devpost.com',
    defaultCategory: 'Hackathons & Competitions',
    description: 'Global online and in-person hackathons with prizes and submission deadlines.',
  },
  {
    name: 'Linux Foundation Events',
    url: 'https://events.linuxfoundation.org/',
    domain: 'events.linuxfoundation.org',
    defaultCategory: 'Tech & Engineering',
    description: 'Open-source engineering summits, cloud conferences, and CFPs worldwide.',
  },
  {
    name: 'Smashing Conferences',
    url: 'https://smashingconf.com/',
    domain: 'smashingconf.com',
    defaultCategory: 'Design & Culture',
    description: 'Front-end engineering, UX design conferences, and live workshops.',
  },
  {
    name: 'Opportunity Desk',
    url: 'https://opportunitydesk.org/',
    domain: 'opportunitydesk.org',
    defaultCategory: 'Fellowships & Grants',
    description: 'International fellowships, scholarships, grants, and youth summits.',
  },
  {
    name: 'SFMOMA Events',
    url: 'https://www.sfmoma.org/events/',
    domain: 'sfmoma.org',
    defaultCategory: 'Arts & Exhibitions',
    description: 'Museum talks, film screenings, exhibitions, and public programs.',
  },
  {
    name: 'Stanford Events',
    url: 'https://events.stanford.edu/',
    domain: 'events.stanford.edu',
    defaultCategory: 'Research & Academia',
    description: 'Public academic lectures, symposia, and interdisciplinary seminars.',
  },
];

export const MY_INTERESTS_FILTER = '__my_interests__';
export const ALL_CATEGORIES_FILTER = '__all__';
