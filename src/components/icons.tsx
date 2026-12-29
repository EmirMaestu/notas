import {
  Baby, Bell, Bike, Bookmark, BookOpen, Bot, Briefcase, BrushCleaning, Bug, Building2, Bus, Cake, CalendarDays, Camera, Car, ChartLine, Check, Clock,
  Cloud, Coffee, Clapperboard, DoorOpen, Dumbbell, Flame, FlaskConical, Folder, Gamepad2, Gift, Globe, GraduationCap, HatGlasses,
  Heart, House, KeyRound, Laptop, Leaf, Lightbulb, Link2, Lock, MapPin, MessageCircle, Moon, Mountain, Music, NotebookPen, Package,
  Palette, PartyPopper, PawPrint, Pizza, Plane, Plus, RadioTower, Rocket, Scale, Search, Settings, Ship, Shirt, ShoppingBag, ShoppingCart,
  Smartphone, Smile, Star, Stethoscope, Sun, Target, Tent, Trash2, TreePalm, TriangleAlert, Trophy, Truck, CircleQuestionMark, Users,
  Utensils, Volleyball, Wallet, Wine, Wrench, X, Zap, Apple, type LucideIcon,
} from 'lucide-react';
import { emojiParts, isIconKey, type IconKey } from '@/lib/emoji';

/** El dibujo de cada icono del catálogo. */
export const ICONS: Record<IconKey, LucideIcon> = {
  home: House, briefcase: Briefcase, building: Building2, tower: RadioTower, car: Car, truck: Truck, bus: Bus, bike: Bike, plane: Plane,
  ship: Ship, tent: Tent, mountain: Mountain, beach: TreePalm, 'map-pin': MapPin, globe: Globe, 'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart, utensils: Utensils, pizza: Pizza, coffee: Coffee, drinks: Wine, fruit: Apple, cake: Cake, gift: Gift,
  party: PartyPopper, settings: Settings, wrench: Wrench, paint: Palette, bot: Bot, laptop: Laptop, phone: Smartphone, bug: Bug,
  rocket: Rocket, bulb: Lightbulb, book: BookOpen, study: GraduationCap, science: FlaskConical, notes: NotebookPen, folder: Folder,
  box: Package, calendar: CalendarDays, clock: Clock, chart: ChartLine, money: Wallet, target: Target, trophy: Trophy, users: Users,
  impersonate: HatGlasses, message: MessageCircle, video: Clapperboard, camera: Camera, music: Music, game: Gamepad2, gym: Dumbbell,
  ball: Volleyball, health: Stethoscope, heart: Heart, baby: Baby, pet: PawPrint, plant: Leaf, sun: Sun, moon: Moon, cloud: Cloud,
  clean: BrushCleaning, clothes: Shirt, door: DoorOpen, key: KeyRound, lock: Lock, law: Scale, search: Search, bell: Bell, alert: TriangleAlert,
  help: CircleQuestionMark, link: Link2, plus: Plus, check: Check, cross: X, trash: Trash2, fire: Flame, bolt: Zap, star: Star,
  smile: Smile, bookmark: Bookmark,
};

/**
 * Marca de una lista o carpeta: su icono teñido con su color o, si no tiene icono, el punto de color.
 * `badge` lo pone sobre un círculo del mismo tono.
 */
export function ListMark({ icon, color, size = 16, badge = false, className = '' }: {
  icon: string | null; color?: string | null; size?: number; badge?: boolean; className?: string;
}) {
  if (!isIconKey(icon)) return <span aria-hidden="true" className={`pui-swatch ${className}`} style={{ backgroundColor: color ?? undefined }} />;
  const Icon = ICONS[icon];
  const style = color ? ({ '--list-color': color } as React.CSSProperties) : undefined;
  if (badge) {
    return (
      <span aria-hidden="true" className={`list-badge ${className}`} style={{ ...style, width: size, height: size }}>
        <Icon size={Math.round(size * 0.62)} />
      </span>
    );
  }
  return <Icon size={size} aria-hidden="true" className={`list-icon ${className}`} style={style} />;
}

/** Un texto con sus emojis dibujados como iconos, del tamaño de la letra. */
export function EmojiText({ children }: { children: string }) {
  return emojiParts(children).map((part, i) => {
    if (typeof part === 'string') return part;
    const Icon = ICONS[part.icon];
    return <Icon key={i} aria-hidden="true" className="text-icon" />;
  });
}
