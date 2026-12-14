import clothingIcon from "@assets/icons/Одежда.svg";
import shoesIcon from "@assets/icons/обувь.svg";
import electronicsIcon from "@assets/icons/техника.svg";
import beautyIcon from "@assets/icons/красота и здоровье.svg";
import sportIcon from "@assets/icons/спорт.svg";
import homeGoodsIcon from "@assets/icons/товары для дома.svg";
import cafesIcon from "@assets/icons/кафе и рестораны.svg";
import groceriesIcon from "@assets/icons/продукты.svg";
import kidsIcon from "@assets/icons/детские товары.svg";
import entertainmentIcon from "@assets/icons/развлечения.svg";
import servicesIcon from "@assets/icons/услуги.svg";
import infrastructureIcon from "@assets/icons/инфраструктура.svg";
import atmsIcon from "@assets/icons/банкомат.svg";
import toiletsIcon from "@assets/icons/туалеты.svg";
import parkingIcon from "@assets/icons/парковка.svg";

export const CATEGORY_ICONS: Readonly<Record<string, string>> = {
  clothing: clothingIcon,
  clothes: clothingIcon,
  shoes: shoesIcon,
  electronics: electronicsIcon,
  "beauty-and-health": beautyIcon,
  sport: sportIcon,
  "home-goods": homeGoodsIcon,
  furniture: homeGoodsIcon,
  "cafes-and-restaurants": cafesIcon,
  groceries: groceriesIcon,
  "kids-goods": kidsIcon,
  entertainment: entertainmentIcon,
  services: servicesIcon,
  infrastructure: infrastructureIcon,
  atms: atmsIcon,
  toilets: toiletsIcon,
  parking: parkingIcon,
};
