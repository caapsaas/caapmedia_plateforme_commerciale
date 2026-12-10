import React, { useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import IconUserCircle from '../icons/IconUserCircle';
import IconSearch from '../icons/IconSearch';
import { useI18n } from '../../i18n';
import { Contact } from '../../types';
import IconMenu from '../icons/IconMenu';
import IconShoppingCart from '../icons/IconShoppingCart';
import { categoryToKeyMap } from '../../constants';
import { Link } from '@tanstack/react-router';
import LogoutConfirmationModal from '../common/LogoutConfirmationModal';

interface ECommerceHeaderProps {
    dashboardPath: string;
    currentCustomer: Contact | null;
    onLogin: (mode?: 'login' | 'signup') => void;
    onLogout: () => void;
    accountPath: string;
    likedItemCount?: number;
    onWishlistClick?: () => void;
    cartItemCount?: number;
    onCartClick?: () => void;
    searchTerm: string;
    onSearchTermChange: (term: string) => void;
    onSelectAllCategories: () => void;
    productHierarchy: { category: string; slug: string; subcategories: { name: string; slug: string }[] }[];
    selectedMainCategory?: string;
    onSelectMainCategory: (category: string) => void;
    onSelectSubcategory: (mainCategory: string, subcategory: string) => void;
}

const ECommerceHeader: React.FC<ECommerceHeaderProps> = (props) => {
    const { t } = useI18n();
    const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
    const [isGuestMenuOpen, setIsGuestMenuOpen] = useState(false);
    const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
    const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
    const [isPublicNavOpen, setIsPublicNavOpen] = useState(false);

    const handleCategoryClick = (mainCategory: string, subCategory?: string) => {
        if (subCategory) {
            props.onSelectSubcategory(mainCategory, subCategory);
        } else {
            props.onSelectMainCategory(mainCategory);
        }
        setIsCategoryMenuOpen(false);
    };

    const handleSelectAllCategories = () => {
        props.onSelectAllCategories();
        setIsCategoryMenuOpen(false);
    };

    const companyLinks = [
        ['/realisations', t('footer.realisations')],
        ['/a-propos', t('publicPages.about')],
        ['/entreprise', t('publicPages.company')],
        ['/contact', t('footer.contact')],
    ] as const;

    const CategoryMenu = () => {
        const [isClosing, setIsClosing] = useState(false);

        const closeMenu = () => {
            setIsClosing(true);
            setTimeout(() => {
                setIsCategoryMenuOpen(false);
                setIsClosing(false);
            }, 300);
        };
        
        return (
            <div className="fixed inset-0 z-40">
                <div 
                    className={`fixed inset-0 modal-backdrop ${isClosing ? 'category-menu-overlay closing' : 'category-menu-overlay'}`}
                    onClick={closeMenu}
                ></div>
                
                <div className={`fixed top-0 left-0 h-full w-80 bg-white shadow-lg z-50 overflow-y-auto ${isClosing ? 'category-menu closing' : 'category-menu'}`}>
                    <div className="p-4 bg-[#231F20] text-white flex justify-between items-center">
                        <h2 className="text-xl font-bold">Toutes nos catégories</h2>
                        <button onClick={closeMenu} className="p-1 rounded-full hover:bg-white/20">
                           <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                    </div>
                    <ul className="p-2">
                        <li>
                            <button
                                onClick={handleSelectAllCategories}
                                className={`w-full text-left font-bold p-2 rounded ${!props.selectedMainCategory ? 'bg-[#c6e911] text-slate-800' : 'hover:bg-slate-100'}`}
                            >
                                Toutes les catégories
                            </button>
                        </li>
                        {props.productHierarchy.map(mainCat => (
                            <li key={mainCat.slug}>
                                <button
                                    onClick={() => handleCategoryClick(mainCat.category)}
                                    className={`w-full text-left font-bold p-2 rounded ${props.selectedMainCategory === mainCat.category ? 'bg-[#c6e911] text-slate-800' : 'hover:bg-slate-100'}`}
                                >
                                    {mainCat.category}
                                </button>
                                <ul className="pl-4 border-l-2 border-slate-200 ml-2">
                                    {mainCat.subcategories.map(subCat => (
                                        <li key={subCat.slug}>
                                            <button onClick={() => handleCategoryClick(mainCat.category, subCat.name)} className="w-full text-left text-sm p-2 hover:bg-slate-100 rounded">{t(categoryToKeyMap[subCat.name] || subCat.name)}</button>
                                        </li>
                                    ))}
                                </ul>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        );
    };

    return (
        <header className="bg-white shadow-sm sticky top-0 z-30">
            {/* Bande supérieure vitrine : accès direct aux pages de présentation de l'entreprise */}
            <div className="bg-[#141619] text-slate-200 border-b border-white/10">
                <div className="container mx-auto px-4 min-h-[42px] py-1 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                        <span className="sm:hidden">CaapMedia · Douala</span>
                        <span className="hidden sm:inline">{t('publicPages.brandSubtitle')}</span>
                    </span>
                    <nav aria-label={t('publicPages.navigation')} className="hidden md:flex items-center gap-1">
                        {companyLinks.map(([to, label]) => (
                            <Link
                                key={to}
                                to={to}
                                className="whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-[#c6e911]"
                            >
                                {label}
                            </Link>
                        ))}
                        <Link
                            to="/contact"
                            className="ml-2 whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-full bg-[#c6e911] px-3 py-1 text-xs font-bold text-[#141A06] transition-colors hover:bg-[#b4d60e]"
                        >
                            <span>{t('publicPages.requestContact')}</span>
                            <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </Link>
                    </nav>
                    <button
                        type="button"
                        onClick={() => setIsPublicNavOpen(open => !open)}
                        aria-expanded={isPublicNavOpen}
                        aria-label={t(isPublicNavOpen ? 'publicPages.closeMenu' : 'publicPages.openMenu')}
                        className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-[#c6e911] md:hidden"
                    >
                        {isPublicNavOpen ? <X className="h-3.5 w-3.5 shrink-0" /> : <Menu className="h-3.5 w-3.5 shrink-0" />}
                        <span>{t('publicPages.company')}</span>
                    </button>
                </div>
                {isPublicNavOpen && (
                    <nav
                        aria-label={t('publicPages.navigation')}
                        className="border-t border-white/10 bg-[#1E2126] px-4 py-2.5 flex flex-wrap gap-2 md:hidden"
                    >
                        {companyLinks.map(([to, label]) => (
                            <Link
                                key={to}
                                to={to}
                                onClick={() => setIsPublicNavOpen(false)}
                                className="inline-flex min-h-[36px] items-center rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white hover:border-[#c6e911] hover:text-[#c6e911]"
                            >
                                {label}
                            </Link>
                        ))}
                    </nav>
                )}
            </div>

            {/* Top Bar */}
            <div className="container mx-auto px-4 py-3.5 flex justify-between items-center gap-3">
                <button onClick={props.onSelectAllCategories} className="flex items-center gap-2.5 p-1.5 rounded-full hover:bg-slate-100 transition-colors" aria-label={t('ecommerce.backToHome')}>
                    <img src="/CaaMedia.png" alt="CaapMedia Logo" className="h-10 w-10 rounded-full object-cover" />
                    <span className="font-display hidden sm:inline text-base font-extrabold tracking-tight text-slate-900">
                        CaapMedia
                    </span>
                </button>
                <div className="flex-1 px-4 lg:px-8 hidden md:block">
                    <div className="relative">
                        <IconSearch className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2"/>
                        <input
                            type="search"
                            placeholder={t('ecommerce.searchPlaceholder')}
                            value={props.searchTerm}
                            onChange={e => props.onSearchTermChange(e.target.value)}
                            className="w-full pl-11 pr-4 py-2.5 border border-slate-300 rounded-full bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#c6e911]"
                        />
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-4">
                    {props.onCartClick && (
                        <button
                            onClick={props.onCartClick}
                            className="relative p-2.5 rounded-full hover:bg-slate-100 transition-colors"
                            aria-label={t('ecommerce.shoppingCart')}
                        >
                            <IconShoppingCart className="h-7 w-7 text-slate-700" />
                            {!!props.cartItemCount && (
                                <span className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center rounded-full bg-[#c6e911] text-slate-800 text-xs font-bold">
                                    {props.cartItemCount > 9 ? '9+' : props.cartItemCount}
                                </span>
                            )}
                        </button>
                    )}
                    <div className="relative">
                        {props.currentCustomer ? (
                            <>
                                <button onClick={() => setIsAccountMenuOpen(!isAccountMenuOpen)} className="p-2.5 rounded-full hover:bg-slate-100 transition-colors" aria-haspopup="true" aria-expanded={isAccountMenuOpen}>
                                    <IconUserCircle className="h-9 w-9 text-slate-700" />
                                </button>
                                {isAccountMenuOpen && (
                                    <div className="absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg py-1 z-20" role="menu">
                                        <Link to={props.accountPath} onClick={() => setIsAccountMenuOpen(false)} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100" role="menuitem">
                                            {t('ecommerce.myAccount')}
                                        </Link>
                                        <button onClick={() => { setIsAccountMenuOpen(false); setIsLogoutConfirmOpen(true); }} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50" role="menuitem">{t('common.logout')}</button>
                                    </div>
                                )}
                            </>
                        ) : (
                            <>
                                <button onClick={() => setIsGuestMenuOpen(!isGuestMenuOpen)} className="p-2.5 rounded-full hover:bg-slate-100 transition-colors" aria-haspopup="true" aria-expanded={isGuestMenuOpen}>
                                    <IconUserCircle className="h-9 w-9 text-slate-700" />
                                </button>
                                {isGuestMenuOpen && (
                                    <div className="absolute right-0 mt-2 w-56 bg-white rounded-md shadow-lg py-1 z-20" role="menu">
                                        <button onClick={() => { props.onLogin('login'); setIsGuestMenuOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100" role="menuitem">{t('ecommerce.customerLogin')}</button>
                                        <Link to={props.dashboardPath} onClick={() => setIsGuestMenuOpen(false)} className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100" role="menuitem">
                                            {t('ecommerce.employeeLogin')}
                                        </Link>
                                        <div className="border-t my-1"></div>
                                        <button onClick={() => { props.onLogin('signup'); setIsGuestMenuOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100" role="menuitem">{t('ecommerce.createAccount')}</button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>
            
             {/* Secondary Nav Bar */}
            <div className="bg-[#c6e911] text-slate-800">
                <div className="container mx-auto px-4 flex items-center h-12">
                    <button onClick={() => setIsCategoryMenuOpen(true)} className="flex items-center gap-2 p-2 font-bold hover:bg-black/10 rounded-md">
                        <IconMenu className="h-6 w-6" stroke="#231F20" />
                        <span>Toutes nos catégories</span>
                    </button>
                    <nav className="hidden lg:flex items-center space-x-6 ml-6">
                        <button
                            onClick={props.onSelectAllCategories}
                            className={`text-sm font-semibold ${!props.selectedMainCategory ? 'underline' : 'hover:underline'}`}
                        >
                            Toutes les catégories
                        </button>
                        {props.productHierarchy.map(cat => (
                            <button
                                key={cat.slug}
                                onClick={() => handleCategoryClick(cat.category)}
                                className={`text-sm font-semibold ${props.selectedMainCategory === cat.category ? 'underline' : 'hover:underline'}`}
                            >
                                {cat.category}
                            </button>
                        ))}
                    </nav>
                </div>
            </div>

            {/* Mobile Search Bar */}
            <div className="md:hidden container mx-auto px-4 pb-3 border-t md:border-t-0">
                <div className="relative">
                    <IconSearch className="h-5 w-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2"/>
                    <input
                        type="search"
                        placeholder={t('ecommerce.searchPlaceholder')}
                        value={props.searchTerm}
                        onChange={e => props.onSearchTermChange(e.target.value)}
                        className="w-full pl-11 pr-4 py-2.5 border border-slate-300 rounded-full bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#c6e911]"
                    />
                </div>
            </div>
             {isCategoryMenuOpen && <CategoryMenu />}
             <LogoutConfirmationModal
                 isOpen={isLogoutConfirmOpen}
                 onClose={() => setIsLogoutConfirmOpen(false)}
                 onConfirm={() => {
                     setIsLogoutConfirmOpen(false);
                     props.onLogout();
                 }}
             />
        </header>
    );
};

export default ECommerceHeader;
