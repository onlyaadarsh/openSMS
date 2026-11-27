import {
  ArrowLeftRight,
  Briefcase,
  Car,
  HeartPulse,
  Receipt,
  Repeat,
  ShoppingBag,
  Sparkles,
  Utensils,
} from 'lucide-react-native';
import React from 'react';

interface CategoryIconProps {
  name: string;
  size?: number;
  color: string;
}

export function CategoryIcon({ name, size = 18, color }: CategoryIconProps) {
  const props = { size, color, strokeWidth: 1.75 };
  switch (name) {
    case 'Utensils':
      return <Utensils {...props} />;
    case 'Car':
      return <Car {...props} />;
    case 'ShoppingBag':
      return <ShoppingBag {...props} />;
    case 'Receipt':
      return <Receipt {...props} />;
    case 'Repeat':
      return <Repeat {...props} />;
    case 'HeartPulse':
      return <HeartPulse {...props} />;
    case 'ArrowLeftRight':
      return <ArrowLeftRight {...props} />;
    case 'Briefcase':
      return <Briefcase {...props} />;
    default:
      return <Sparkles {...props} />;
  }
}
