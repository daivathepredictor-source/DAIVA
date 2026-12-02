import React, { useEffect, useRef } from 'react';

export const CelestialBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Star data
    const starsCount = 200;
    const stars: { x: number; y: number; radius: number; alpha: number; speed: number; pulseSpeed: number }[] = [];

    for (let i = 0; i < starsCount; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 1.5 + 0.3,
        alpha: Math.random() * 0.8 + 0.2,
        speed: Math.random() * 0.005 + 0.002,
        pulseSpeed: Math.random() * 0.03 + 0.01,
      });
    }

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('resize', handleResize);

    let time = 0;

    const render = () => {
      time += 0.01;
      ctx.clearRect(0, 0, width, height);

      // Deep space base gradient
      const bgGrad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        0,
        width / 2,
        height / 2,
        Math.max(width, height)
      );
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(0.6, '#080d1a');
      bgGrad.addColorStop(1, '#030712');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Glowing Nebulae Cloud 1 (Deep Blue / Indigo)
      const neb1X = width / 2 + Math.sin(time * 0.2) * 80;
      const neb1Y = height / 2 + Math.cos(time * 0.15) * 80;
      const neb1 = ctx.createRadialGradient(neb1X, neb1Y, 10, neb1X, neb1Y, width * 0.45);
      neb1.addColorStop(0, 'rgba(30, 58, 138, 0.25)');
      neb1.addColorStop(0.5, 'rgba(15, 23, 42, 0.1)');
      neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, width, height);

      // Glowing Nebulae Cloud 2 (Electric Azure Blue Wave)
      const neb2X = width / 2 - Math.cos(time * 0.18) * 100;
      const neb2Y = height / 2 - Math.sin(time * 0.25) * 100;
      const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 20, neb2X, neb2Y, width * 0.35);
      neb2.addColorStop(0, 'rgba(59, 130, 246, 0.18)');
      neb2.addColorStop(0.6, 'rgba(30, 64, 175, 0.05)');
      neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, width, height);

      // Render Stars
      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        star.alpha += Math.sin(time * star.pulseSpeed) * 0.005;

        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0.1, Math.min(1, star.alpha))})`;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = star.radius > 1 ? 4 : 0;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      
      {/* Radial Grid Overlay */}
      <div 
        className="absolute inset-0 opacity-40 pointer-events-none" 
        style={{
          backgroundImage: 'radial-gradient(#60a5fa 1px, transparent 1px)',
          backgroundSize: '60px 60px',
          maskImage: 'radial-gradient(circle, black, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(circle, black, transparent 80%)'
        }}
      />
      
      {/* Ambient Radial Blur Lights */}
      <div className="absolute bottom-0 left-0 w-1/3 h-1/3 bg-blue-900/10 blur-[120px] pointer-events-none" />
      <div className="absolute top-1/4 right-0 w-1/4 h-1/4 bg-purple-900/10 blur-[100px] pointer-events-none" />

      {/* Subtle Corner Reticles */}
      <div className="absolute top-4 left-4 w-12 h-12 border-t border-l border-blue-400/20 rounded-tl-lg" />
      <div className="absolute top-4 right-4 w-12 h-12 border-t border-r border-blue-400/20 rounded-tr-lg" />
      <div className="absolute bottom-4 left-4 w-12 h-12 border-b border-l border-blue-400/20 rounded-bl-lg" />
      <div className="absolute bottom-4 right-4 w-12 h-12 border-b border-r border-blue-400/20 rounded-br-lg" />
    </div>
  );
};
