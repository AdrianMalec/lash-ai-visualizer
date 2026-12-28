import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Eraser } from 'lucide-react';

export function SignaturePad({ onChange }: { onChange: (data: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const context = canvasRef.current!.getContext('2d')!;
    const p = point(event);
    context.beginPath(); context.moveTo(p.x, p.y);
    drawing.current = true;
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    event.preventDefault();
    const context = canvasRef.current!.getContext('2d')!;
    const p = point(event);
    context.lineWidth = 3; context.lineCap = 'round'; context.lineJoin = 'round'; context.strokeStyle = '#171510';
    context.lineTo(p.x, p.y); context.stroke();
  };
  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false; setEmpty(false);
    onChange(canvasRef.current!.toDataURL('image/png'));
  };
  const clear = () => {
    const canvas = canvasRef.current!;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    setEmpty(true); onChange('');
  };

  return <div>
    <canvas ref={canvasRef} width={700} height={180} aria-label="Pole podpisu klientki"
      className="w-full h-40 bg-white border border-input touch-none cursor-crosshair"
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} />
    <div className="flex items-center justify-between mt-2 gap-3">
      <p className="text-xs text-muted-foreground">Podpisz palcem lub myszą w polu powyżej.</p>
      <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={empty}><Eraser /> Wyczyść</Button>
    </div>
  </div>;
}
