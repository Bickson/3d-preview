import { Vector3 } from "three";

const isOversized = (size: Vector3): { oversize: boolean, oversizeReason: string} => {
  let oversize = false;
  let oversizeReason = '';
  const exceeded = [];
  if (size.x > 300) exceeded.push(`width ${size.x.toFixed(2)} mm`);
  if (size.y > 300) exceeded.push(`depth ${size.y.toFixed(2)} mm`);
  if (size.z > 300) exceeded.push(`height ${size.z.toFixed(2)} mm`);
  oversize = exceeded.length > 0;
  oversizeReason = oversize
    ? `This model exceeds our build volume (30×30×30 cm) in: ${exceeded.join(', ')}.`
    : '';

  return {
    oversize,
    oversizeReason
  }
}

export {
  isOversized
}