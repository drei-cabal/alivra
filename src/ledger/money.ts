export function pesos(centavos: number) {
  if (!Number.isSafeInteger(centavos)) throw new RangeError('Expected integer centavos');
  const digits = String(Math.abs(centavos)).padStart(3, '0');
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (centavos < 0 ? '-₱' : '₱') + whole + '.' + digits.slice(-2);
}

export function parseAmount(raw: string, signed = false) {
  const input = raw.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(input)) throw Error('Enter pesos with up to two decimal places.');
  const [whole, part = ''] = input.split('.');
  const cents = Number(whole + part.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || !cents || (!signed && cents < 0))
    throw Error('Enter a valid non-zero amount.');
  return cents;
}

export function decimal(cents: number) {
  return pesos(cents).replace(/[₱,]/g, '');
}
