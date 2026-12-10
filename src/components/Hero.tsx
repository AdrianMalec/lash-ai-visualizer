import heroEye from "@/assets/hero-eye.jpg";
import { ArrowRight, ArrowUpRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Hero = () => {
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <section id="hero" className="lash-hero relative flex items-center overflow-hidden">
      <div className="absolute inset-0">
        <img src={heroEye} alt="Zbliżenie oka ze stylizacją przedłużonych rzęs" className="h-full w-full object-cover object-[65%_center]" width={1920} height={1080} fetchPriority="high" />
        <div className="absolute inset-0 lash-hero-overlay" />
      </div>
      <div className="container relative z-10 pt-44 pb-12 md:pt-36 md:pb-20">
        <div className="max-w-xl animate-float-in">
          <span className="inline-flex items-center gap-2 text-xs font-medium uppercase text-primary mb-6"><Sparkles size={15} /> Twoje spojrzenie, na nowo</span>
          <h1 className="font-display text-5xl sm:text-6xl md:text-8xl leading-none mb-5">LASHIQUE<span className="text-primary">.</span></h1>
          <p className="font-display text-4xl md:text-5xl leading-tight mb-6">Rzęsy, które są<br /><span className="italic text-primary">naprawdę Twoje.</span></p>
          <p className="text-sm md:text-base text-foreground/80 max-w-sm leading-relaxed mb-8">Przymierz stylizację AI, znajdź salon dopasowany do Twojego efektu i umów wizytę.</p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" onClick={() => scrollTo("scanner")} className="group h-12 shadow-gold">Przymierz rzęsy<ArrowRight className="group-hover:translate-x-1 transition-transform" /></Button>
            <Button size="lg" variant="outline" onClick={() => scrollTo("gallery")} className="h-12 bg-background/30 border-foreground/25">Inspiracje<ArrowUpRight /></Button>
          </div>
          <div className="mt-10 md:mt-14 flex flex-wrap gap-x-6 gap-y-3 border-t border-foreground/20 pt-5 text-xs text-foreground/80">
            <span><span className="text-primary mr-2">01</span>Twój efekt</span>
            <span><span className="text-primary mr-2">02</span>Twój salon</span>
            <span><span className="text-primary mr-2">03</span>Twoja wizyta</span>
          </div>
        </div>
      </div>
    </section>
  );
};
