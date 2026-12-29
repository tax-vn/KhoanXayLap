const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];

function readThreeDigits(num: number, isFull: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const units = num % 10;
  let result = '';

  if (hundreds > 0 || isFull) {
    result += DIGITS[hundreds] + ' trăm';
    if (tens === 0 && units > 0) {
      result += ' linh';
    }
  }

  if (tens > 1) {
    result += (result ? ' ' : '') + DIGITS[tens] + ' mươi';
    if (units === 1) {
      result += ' mốt';
    } else if (units === 4) {
      result += ' tư';
    } else if (units === 5) {
      result += ' lăm';
    } else if (units > 0) {
      result += ' ' + DIGITS[units];
    }
  } else if (tens === 1) {
    result += (result ? ' ' : '') + 'mười';
    if (units === 5) {
      result += ' lăm';
    } else if (units > 0) {
      result += ' ' + DIGITS[units];
    }
  } else if (units > 0) {
    result += (result ? ' ' : '') + DIGITS[units];
  }

  return result.trim();
}

export function numberToVietnameseWords(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded === 0) return 'Không đồng chẵn./.';
  const isNegative = rounded < 0;
  let n = Math.abs(rounded);

  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      const isFull = i < groups.length - 1;
      parts.push(readThreeDigits(g, isFull) + SCALES[i]);
    }
  }

  const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
  const capitalized = joined.charAt(0).toUpperCase() + joined.slice(1);
  return `${isNegative ? 'Âm ' : ''}${capitalized} đồng chẵn./.`;
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount || 0));
}

export function formatDateVN(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateLongVN(isoDate: string): string {
  if (!isoDate) return 'ngày ... tháng ... năm ...';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `ngày ${parts[2]} tháng ${parts[1]} năm ${parts[0]}`;
}
