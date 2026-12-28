// Drift in percent at which each stage is expected. [from, to, wording, where the range comes from]
// 'brief': given in the task; 'estimate': our own reading of typical tests, not taken from one data set.
export const WANT = {
  '1970 column': { 'diagonal crack': [0.7, 1.4, 'about 1%', 'brief'], 'all bars bowed': [1, 4, 'with the crack opening', 'estimate'] },
  'modern column': { 'fine horizontal cracks': [0.1, 0.8, 'below 1%', 'estimate'], 'cover flakes off': [1.5, 2.0, '1.5 to 2%', 'brief'], 'first bar bows out': [4, 5, '4 to 5%', 'brief'], 'first bar snaps': [4.5, 8, 'after bowing back and forth', 'estimate'] },
  '1970 joint': { 'joint cracks': [0.3, 1.2, 'about 0.5 to 1%', 'estimate'], 'joint core breaks up': [1.5, 4, '2 to 4%', 'estimate'] },
  'modern joint': { 'joint cracks': [0.5, 1.5, 'about 1%', 'estimate'], 'joint core breaks up': [3, 6, '3 to 5%', 'estimate'] },
};
