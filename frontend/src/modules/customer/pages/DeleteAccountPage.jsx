import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChevronLeft, Trash2, LogIn, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@core/context/AuthContext';
import { useSettings } from '@core/context/SettingsContext';
import { customerApi } from '../services/customerApi';

const APP_NAME = 'Discount Bazaar';
const FALLBACK_SUPPORT_EMAIL = 'support@discountbazaar.co.in';
const DELETE_CONFIRM_WORD = 'DELETE';
const EMAIL_REQUEST_DAYS = 7;

/**
 * Public account-deletion page (/delete-account), linked from the app store
 * listings. Works without a session: signed-out visitors can sign in with
 * OTP and come back here, or ask support to delete the account by email.
 */
const DeleteAccountPage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, logout, isAuthenticated, isLoading } = useAuth();
    const { settings } = useSettings();
    const supportEmail = settings?.supportEmail || FALLBACK_SUPPORT_EMAIL;
    const isSignedIn = isAuthenticated && !isLoading;

    const goBack = () => {
        if (window.history.length > 1) navigate(-1);
        else navigate('/');
    };

    const mailto = `mailto:${supportEmail}?subject=${encodeURIComponent(`${APP_NAME} account deletion request`)}&body=${encodeURIComponent(
        `Please delete my ${APP_NAME} account.\n\nRegistered mobile number: \nName on the account: \n`,
    )}`;

    return (
        <div className="min-h-screen bg-slate-50 pb-20 font-['Outfit',_sans-serif]">
            <div className="sticky top-0 z-30 bg-slate-50/95 backdrop-blur-sm px-4 pt-4 pb-3 border-b border-slate-200/60 mb-6 flex items-center gap-2">
                <button
                    onClick={goBack}
                    aria-label="Go back"
                    className="w-10 h-10 flex items-center justify-center hover:bg-slate-200/70 rounded-full transition-colors -ml-1"
                >
                    <ChevronLeft size={22} className="text-slate-800" />
                </button>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Delete {APP_NAME} Account</h1>
            </div>

            <div className="w-full flex justify-center px-4">
                <div className="w-full max-w-md space-y-4">
                    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
                        <div className="w-12 h-12 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center mb-4 mx-auto">
                            <Trash2 size={24} />
                        </div>
                        <h2 className="text-xl font-black text-slate-900 text-center mb-2">
                            Delete your {APP_NAME} account?
                        </h2>
                        <DeletionDetails walletBalance={isSignedIn ? Math.floor(Number(user?.walletBalance || 0)) : 0} />

                        {isLoading ? (
                            <div className="flex justify-center py-4">
                                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
                            </div>
                        ) : isSignedIn ? (
                            <ConfirmDelete onCancel={goBack} onDeleted={() => logout('customer')} />
                        ) : (
                            <div className="space-y-3">
                                <p className="text-sm font-semibold text-slate-700 text-center">
                                    Sign in with your registered mobile number (OTP) to delete your account.
                                </p>
                                <button
                                    onClick={() => navigate('/login', { state: { from: location } })}
                                    className="w-full py-3.5 rounded-2xl bg-primary text-primary-foreground font-bold flex items-center justify-center gap-2 transition-all active:scale-95"
                                >
                                    <LogIn size={18} /> Sign in to continue
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Steps, and the email route for anyone who can't sign in */}
                    <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
                        <h3 className="text-base font-black text-slate-900 mb-3">How to delete your account</h3>
                        <ol className="text-sm text-slate-600 list-decimal pl-5 space-y-1.5 mb-5">
                            <li>Open this page (discountbazaar.co.in/delete-account) or go to <b>Profile → Delete account</b> in the {APP_NAME} app.</li>
                            <li>Sign in with your registered mobile number and the OTP sent to it.</li>
                            <li>Type <b>{DELETE_CONFIRM_WORD}</b> and tap <b>Delete</b>. Your account is deleted immediately.</li>
                        </ol>
                        <h3 className="text-base font-black text-slate-900 mb-2">Can't sign in?</h3>
                        <p className="text-sm text-slate-600 mb-3">
                            Email <a href={mailto} className="font-bold text-primary underline break-all">{supportEmail}</a> from
                            any address with the subject "Account deletion request" and your registered mobile number. We
                            verify the request and delete the account within {EMAIL_REQUEST_DAYS} days, then confirm by email.
                        </p>
                        <a
                            href={mailto}
                            className="w-full py-3 rounded-2xl border border-slate-200 text-slate-700 font-bold flex items-center justify-center gap-2 hover:bg-slate-50 transition-colors"
                        >
                            <Mail size={18} /> Email a deletion request
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );
};

const DeletionDetails = ({ walletBalance }) => (
    <>
        <p className="text-sm font-medium text-slate-500 text-center mb-3">
            This is permanent. Your name, mobile number, email, profile photo, saved addresses, cart and
            wishlist are deleted, and you are signed out.
        </p>
        <ul className="text-xs text-slate-500 list-disc pl-5 space-y-1 mb-4">
            <li><b>When:</b> deletion from this page takes effect immediately. Requests sent by email are completed within {EMAIL_REQUEST_DAYS} days.</li>
            <li><b>What we keep:</b> order invoices and payment records, only as required by applicable tax and accounting laws. They are no longer linked to your name or mobile number.</li>
            {walletBalance > 0 && (
                <li className="text-red-600 font-semibold">Your wallet balance of ₹{walletBalance} will be lost.</li>
            )}
            <li>Accounts with orders still in progress can't be deleted until those orders are delivered or cancelled.</li>
        </ul>
    </>
);

const ConfirmDelete = ({ onCancel, onDeleted }) => {
    const [confirmText, setConfirmText] = React.useState('');
    const [isDeleting, setIsDeleting] = React.useState(false);
    const canDelete = confirmText.trim().toUpperCase() === DELETE_CONFIRM_WORD && !isDeleting;

    const handleDelete = async () => {
        if (!canDelete) return;
        setIsDeleting(true);
        try {
            await customerApi.deleteAccount();
            toast.success(`Your ${APP_NAME} account has been deleted`);
            onDeleted();
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Could not delete your account. Please try again.');
            setIsDeleting(false);
        }
    };

    return (
        <>
            <label htmlFor="delete-confirm" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Type <span className="font-black text-red-600">{DELETE_CONFIRM_WORD}</span> to confirm
            </label>
            <input
                id="delete-confirm"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleDelete(); }}
                disabled={isDeleting}
                autoComplete="off"
                className="w-full mb-5 px-4 py-3 rounded-2xl border border-slate-200 text-sm font-semibold focus:outline-none focus:border-red-400"
                placeholder={DELETE_CONFIRM_WORD}
            />
            <div className="flex gap-3">
                <button
                    onClick={onCancel}
                    disabled={isDeleting}
                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-colors disabled:opacity-60"
                >
                    Cancel
                </button>
                <button
                    onClick={handleDelete}
                    disabled={!canDelete}
                    className="flex-1 py-3.5 rounded-2xl bg-red-500 text-white font-bold hover:bg-red-600 transition-colors shadow-lg shadow-red-500/30 disabled:opacity-50 disabled:shadow-none"
                >
                    {isDeleting ? 'Deleting…' : 'Delete'}
                </button>
            </div>
        </>
    );
};

export default DeleteAccountPage;
