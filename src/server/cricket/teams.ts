import type { TeamInfo } from '../../lib/types.js';

export interface SquadDefinition {
  team: TeamInfo;
  batters: string[]; // 11 players in batting order
  bowlers: string[]; // Primary bowling rotation (5-6 bowlers)
}

export const SQUADS: Record<string, SquadDefinition> = {
  MUM: {
    team: { code: 'MUM', name: 'Mumbai Blaze', color: '#00E5FF' },
    batters: [
      'Aarav Kulkarni',
      'Rohan Deshmukh',
      'Kabir Nair',
      'Vivaan Shetty',
      'Devansh Sawant',
      'Siddharth Rao',
      'Tanmay Joshi',
      'Pranav Gokhale',
      'Omkar Bhosale',
      'Arjun Malhotra',
      'Yashwardhan Patil',
    ],
    bowlers: [
      'Arjun Malhotra',
      'Yashwardhan Patil',
      'Omkar Bhosale',
      'Pranav Gokhale',
      'Tanmay Joshi',
      'Siddharth Rao',
    ],
  },
  BLR: {
    team: { code: 'BLR', name: 'Bengaluru Pulse', color: '#FF3B5C' },
    batters: [
      'Ishaan Verma',
      'Vikramaditya Menon',
      'Karthik Gowda',
      'Nikhil Hegde',
      'Reyansh Bhat',
      'Raghavendra Iyer',
      'Aditya Kamath',
      'Samarth Rao',
      'Harshil Jain',
      'Varun Krishnan',
      'Darshan Alva',
    ],
    bowlers: [
      'Varun Krishnan',
      'Darshan Alva',
      'Harshil Jain',
      'Samarth Rao',
      'Aditya Kamath',
      'Raghavendra Iyer',
    ],
  },
  CHE: {
    team: { code: 'CHE', name: 'Chennai Surge', color: '#FFB020' },
    batters: [
      'Anirudh Subramanian',
      'Prashanth Murugan',
      'Gautam Narayanan',
      'Surya Balaji',
      'Kavin Raj',
      'Deepak Venkat',
      'Manoj Sundaram',
      'Sharath Chandran',
      'Vignesh Raman',
      'Aravind Sekar',
      'Bharath Kumar',
    ],
    bowlers: [
      'Aravind Sekar',
      'Bharath Kumar',
      'Vignesh Raman',
      'Sharath Chandran',
      'Manoj Sundaram',
    ],
  },
  DEL: {
    team: { code: 'DEL', name: 'Delhi Strikers', color: '#60A5FA' },
    batters: [
      'Shourya Khanna',
      'Raghav Kapoor',
      'Naman Sethi',
      'Aryan Malhotra',
      'Kunal Tiwari',
      'Mayank Bhardwaj',
      'Parth Arora',
      'Ritvik Chawla',
      'Tushar Grover',
      'Dhruv Talwar',
      'Sanchit Bedi',
    ],
    bowlers: [
      'Dhruv Talwar',
      'Sanchit Bedi',
      'Tushar Grover',
      'Ritvik Chawla',
      'Parth Arora',
    ],
  },
  HYD: {
    team: { code: 'HYD', name: 'Hyderabad Royals', color: '#A855F7' },
    batters: [
      'Srinivas Reddy',
      'Tejas Varma',
      'Adarsh Naidu',
      'Pavan Krishna',
      'Lohith Goud',
      'Chaitanya Raju',
      'Naveen Prasad',
      'Sandeep Chowdary',
      'Murali Kiran',
      'Tarun Sharma',
      'Kishore Babu',
    ],
    bowlers: [
      'Tarun Sharma',
      'Kishore Babu',
      'Murali Kiran',
      'Sandeep Chowdary',
      'Naveen Prasad',
    ],
  },
  KOL: {
    team: { code: 'KOL', name: 'Kolkata Titans', color: '#C8FF00' },
    batters: [
      'Saptarshi Sen',
      'Ritabrata Roy',
      'Aniket Banerjee',
      'Soumyadeep Das',
      'Debanjan Bose',
      'Shubhankar Ghosh',
      'Abhishek Mitra',
      'Srijit Chatterjee',
      'Pritam Sarkar',
      'Arka Mukherjee',
      'Subhajit Pal',
    ],
    bowlers: [
      'Arka Mukherjee',
      'Subhajit Pal',
      'Pritam Sarkar',
      'Srijit Chatterjee',
      'Abhishek Mitra',
    ],
  },
};

export function getSquad(code: string, fallbackTeam?: TeamInfo): SquadDefinition {
  const existing = SQUADS[code.toUpperCase()];
  if (existing) return existing;
  const team = fallbackTeam ?? { code: code.toUpperCase(), name: code.toUpperCase(), color: '#C8FF00' };
  return {
    team,
    batters: Array.from({ length: 11 }, (_, i) => `${team.code} Batter ${i + 1}`),
    bowlers: Array.from({ length: 5 }, (_, i) => `${team.code} Bowler ${i + 1}`),
  };
}
