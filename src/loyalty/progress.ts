const GOLD_THRESHOLD = 120_000_000;
const DIAMOND_THRESHOLD = 180_000_000;

export function projectedLevel(sales:number,level:string){
 if(sales>=DIAMOND_THRESHOLD && level!=='DIAMANTE')return 'DIAMANTE';
 if(sales>=GOLD_THRESHOLD && level==='PLATA')return 'ORO';
 return null;
}
const benefits = {
  ORO: ['Prioridad en soporte 24/7', 'Descuento 5% en hardware', 'Asesor dedicado'],
  DIAMANTE: ['Prioridad máxima', 'Descuento 10% en hardware', 'Consultoría gratuita', 'Invitación eventos VIP'],
};

export function calculateProgress(sales: number, currentLevel: string | null = null) {
  // PHP strtoupper only uppercases ASCII. Other legacy characters pass through.
  const level = (currentLevel ?? 'PLATA').replace(/[a-z]/g, (letter) => letter.toUpperCase());

  if (level === 'DIAMANTE') {
    return { current_level: level, next_level: null, percentage: 100, missing: 0, is_max: true };
  }

  const isGold = level === 'ORO';
  const nextLevel = isGold ? 'DIAMANTE' : 'ORO';
  const target = isGold ? DIAMOND_THRESHOLD : GOLD_THRESHOLD;
  const previousTarget = isGold ? GOLD_THRESHOLD : 0;
  const progress = Math.max(0, sales - previousTarget);
  const percentage = Math.min(100, (progress / (target - previousTarget)) * 100);
  const lowerTenth = Math.floor(percentage * 10);
  // Compare against the midpoint before scaling, as PHP does for round($value, 1).
  const roundedTenth = percentage >= (lowerTenth + 0.5) / 10 ? lowerTenth + 1 : lowerTenth;

  return {
    current_level: level,
    next_level: nextLevel,
    percentage: roundedTenth / 10,
    missing: Math.max(0, target - sales),
    target,
    is_max: false,
    benefits: benefits[nextLevel],
  };
}
