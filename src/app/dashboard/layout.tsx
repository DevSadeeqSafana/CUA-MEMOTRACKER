import { auth, signOut } from '@/auth';
import Sidebar from '@/components/layout/Sidebar';
import GlobalSearch from '@/components/layout/GlobalSearch';
import NotificationBell from '@/components/layout/NotificationBell';
import BuzzIndicator from '@/components/layout/BuzzIndicator';
import UserMenu from '@/components/layout/UserMenu';
import ServiceWorkerRegister from '@/components/pwa/ServiceWorkerRegister';
import InstallPrompt from '@/components/pwa/InstallPrompt';
import OfflineStatus from '@/components/pwa/OfflineStatus';
import EnableNotificationsPrompt from '@/components/pwa/EnableNotificationsPrompt';

export default async function DashboardLayout({
    children,
    modal,
}: {
    children: React.ReactNode;
    /** Compose window (intercepted /dashboard/memos/new), shown over the current page */
    modal: React.ReactNode;
}) {
    const session = await auth();
    const userRoles = (session?.user as any)?.role || [];

    async function handleSignOut() {
        'use server';
        await signOut();
    }

    return (
        <div className="min-h-screen bg-[#f4f7fb] text-slate-900 overflow-hidden font-sans relative">
            {/* Apply the saved sidebar width before the first paint (no jump on load) */}
            <script
                dangerouslySetInnerHTML={{
                    __html: "try{if(localStorage.getItem('cua.sidebar')==='collapsed')document.documentElement.dataset.sidebar='collapsed'}catch(e){}",
                }}
            />
            <Sidebar userRoles={userRoles} />

            {/* Main Content Area - Shifted for fixed sidebar */}
            <main className="md:pl-64 md:sb-collapsed:pl-[4.5rem] transition-[padding] duration-300 w-full flex flex-col min-h-screen h-screen overflow-y-auto bg-[radial-gradient(ellipse_at_top_right,#dde9f6_0%,#eef3fa_40%,#f4f7fb_75%)] relative pt-16 md:pt-0">
                {/* Top bar: global search, notifications and account menu; sticky while the page scrolls */}
                <header className="sticky top-0 z-30 bg-white/75 backdrop-blur-md border-b border-slate-200/70">
                    {/* Offline notice and replies waiting to be sent */}
                    <OfflineStatus />
                    <div className="max-w-[1400px] mx-auto px-4 md:px-8 lg:px-10 h-16 flex items-center gap-3">
                        <GlobalSearch />
                        <div className="ml-auto flex items-center gap-2">
                            <BuzzIndicator />
                            <NotificationBell />
                            <UserMenu
                                name={session?.user?.name}
                                email={session?.user?.email}
                                roles={userRoles}
                                handleSignOut={handleSignOut}
                            />
                        </div>
                    </div>
                </header>

                {/* Page Content: same box and side padding as the top bar, so the edges line up */}
                <div className="flex-grow py-4 md:py-8 lg:py-10 scroll-smooth">
                    <div className="max-w-[1400px] mx-auto px-4 md:px-8 lg:px-10 pb-10">
                        {children}
                    </div>
                </div>
            </main>
            {modal}
            {/* Installable app: updates, and the install suggestion on phones and tablets */}
            <ServiceWorkerRegister userId={session?.user?.id ?? null} />
            <InstallPrompt />
            <EnableNotificationsPrompt userId={session?.user?.id ?? null} />
        </div>
    );
}
