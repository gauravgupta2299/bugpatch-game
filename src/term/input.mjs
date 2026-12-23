// Raw stdin chunk → key list. SS3 arrows (\x1bOA) are normalised to CSI (\x1b[A).
export function parseKeys(chunk) {
  const keys = [], re = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|\x1b|[\s\S]/g;
  let m;
  while ((m = re.exec(chunk))) keys.push(m[0].replace('\x1bO', '\x1b['));
  return keys;
}
