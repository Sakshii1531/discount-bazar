import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@core/context/AuthContext';
import { customerApi } from '../services/customerApi';

const DELETE_CONFIRM_WORD = 'DELETE';

/**
 * Account deletion at its own URL (/delete-account), so it can be linked
 * directly (e.g. from an app store listing). Visitors who aren't signed in
 * are sent to login first and brought back here.
 */
const DeleteAccountPage = () => {
    const navigate = useNavigate();
    const { user, logout } = useAuth();
    const [confirmText, setConfirmText] = React.useState('');
    const [isDeleting, setIsDeleting] = React.useState(false);
    const walletBalance = Math.floor(Number(user?.walletBalance || 0));
    const canDelete = confirmText.trim().toUpperCase() === DELETE_CONFIRM_WORD && !isDeleting;

    const goBack = () => {
        if (window.history.length > 1) navigate(-1);
        else navigate('/profile');
    };

    const handleDelete = async () => {
        if (!canDelete) return;
        setIsDeleting(true);
        try {
            await customerApi.deleteAccount();
            toast.success('Your account has been deleted');
            logout('customer');
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Could not delete your account. Please try again.');
            setIsDeleting(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 pb-20 font-['Outfit',_sans-serif]">
            <div className="sticky top-0 z-30 bg-slate-50/95 backdrop-blur-sm px-4 pt-4 pb-3 border-b border-slate-200/60 mb-6 flex items-center gap-2">
                <button
                    onClick={goBack}
                    className="w-10 h-10 flex items-center justify-center hover:bg-slate-200/70 rounded-full transition-colors -ml-1"
                >
                    <ChevronLeft size={22} className="text-slate-800" />
                </button>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Delete Account</h1>
            </div>

            <div className="max-w-md mx-auto px-4">
                <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
                    <div className="w-12 h-12 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center mb-4 mx-auto">
                        <Trash2 size={24} />
                    </div>
                    <h2 className="text-xl font-black text-slate-900 text-center mb-2">Delete your account?</h2>
                    <p className="text-sm font-medium text-slate-500 text-center mb-3">
                        This is permanent. Your profile, saved addresses, cart and wishlist will be removed and you will be signed out.
                    </p>
                    <ul className="text-xs text-slate-500 list-disc pl-5 space-y-1 mb-4">
                        <li>Order and payment records are kept as required by law, but no longer linked to your details.</li>
                        {walletBalance > 0 && (
                            <li className="text-red-600 font-semibold">Your wallet balance of ₹{walletBalance} will be lost.</li>
                        )}
                        <li>Accounts with orders still in progress can't be deleted.</li>
                    </ul>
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
                            onClick={goBack}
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
                </div>
            </div>
        </div>
    );
};

export default DeleteAccountPage;
