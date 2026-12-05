import { useTheme } from '../contexts/ThemeContext'
import { useSignIn, useSignUp, useAuth, useClerk } from '@clerk/react'
import { useState } from 'react'
import { api } from '../lib/api'

function Auth() {
    const { isDark } = useTheme()
    const [mode, setMode] = useState<'signin' | 'signup'>('signin')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirm, setShowConfirm] = useState(false)
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [fullName, setFullName] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const [verifying, setVerifying] = useState(false)
    const [verificationCode, setVerificationCode] = useState('')
    const [mfaVerifying, setMfaVerifying] = useState(false)
    const [mfaCode, setMfaCode] = useState('')
    const [mfaStrategy, setMfaStrategy] = useState<'totp' | 'email_code' | 'phone_code' | 'backup_code'>('totp')

    const signInHook = useSignIn();
    const signUpHook = useSignUp();
    const { getToken } = useAuth();
    const { setActive } = useClerk();

    const registerTeacher = async () => {
        const token = await getToken()
        if (!token) return
        await api.teachers.me(token, { email, full_name: fullName }).catch(() => {
            // Non-blocking — teacher record creation failure shouldn't block the user
        })
    }

    const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        try {
            if (mode === 'signin') {
                const { signIn } = signInHook
                if (!signIn) return

                const { error } = await signIn.password({ identifier: email, password })
                if (error) {
                    setError(error.message)
                    return
                }

                if (signIn.status === 'needs_second_factor') {
                    const factor = signIn.supportedSecondFactors?.[0]
                    const strategy = (factor?.strategy ?? 'totp') as 'totp' | 'email_code' | 'phone_code' | 'backup_code'
                    setMfaStrategy(strategy)
                    if (strategy === 'email_code') {
                        await signIn.mfa.sendEmailCode()
                    } else if (strategy === 'phone_code') {
                        await signIn.mfa.sendPhoneCode()
                    }
                    setMfaVerifying(true)
                    return
                }

                if (signIn.createdSessionId) {
                    await setActive({ session: signIn.createdSessionId })
                }

                try { await registerTeacher() } catch { /* non-blocking */ }
                window.location.href = '/'
            } else {
                if (password !== confirmPassword) {
                    setError('Passwords do not match')
                    return
                }

                const { signUp } = signUpHook
                if (!signUp) return

                const { error } = await signUp.password({
                    emailAddress: email,
                    password,
                    firstName: fullName.split(' ')[0],
                    lastName: fullName.split(' ').slice(1).join(' '),
                })
                if (error) {
                    setError(error.message)
                    return
                }

                if (signUp.unverifiedFields.includes('email_address')) {
                    const { error: sendError } = await signUp.verifications.sendEmailCode()
                    if (sendError) {
                        setError(sendError.message)
                        return
                    }
                    setVerifying(true)
                    return
                }

                const { error: finalizeError } = await signUp.finalize()
                if (finalizeError) {
                    setError(finalizeError.message)
                    return
                }

                await registerTeacher()
                window.location.href = '/'
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Something went wrong'
            setError(message)
        } finally {
            setLoading(false)
        }
    }

    const handleVerify = async (e: React.SyntheticEvent<HTMLFormElement>) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        try {
            const { signUp } = signUpHook
            if (!signUp) return

            const { error } = await signUp.verifications.verifyEmailCode({ code: verificationCode })
            if (error) {
                setError(error.message)
                return
            }

            const { error: finalizeError } = await signUp.finalize()
            if (finalizeError) {
                setError(finalizeError.message)
                return
            }

            await registerTeacher()
            window.location.href = '/'
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Something went wrong'
            setError(message)
        } finally {
            setLoading(false)
        }
    }

    const handleResendCode = async () => {
        setError('')
        setLoading(true)
        try {
            const { signUp } = signUpHook
            if (!signUp) return

            const { error } = await signUp.verifications.sendEmailCode()
            if (error) {
                setError(error.message)
                return
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Something went wrong'
            setError(message)
        } finally {
            setLoading(false)
        }
    }

    const handleMfa = async (e: React.SyntheticEvent<HTMLFormElement>) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        try {
            const { signIn } = signInHook
            if (!signIn) return

            let mfaError: { message: string } | null = null
            if (mfaStrategy === 'totp') {
                const { error } = await signIn.mfa.verifyTOTP({ code: mfaCode })
                mfaError = error
            } else if (mfaStrategy === 'email_code') {
                const { error } = await signIn.mfa.verifyEmailCode({ code: mfaCode })
                mfaError = error
            } else if (mfaStrategy === 'phone_code') {
                const { error } = await signIn.mfa.verifyPhoneCode({ code: mfaCode })
                mfaError = error
            } else {
                const { error } = await signIn.mfa.verifyBackupCode({ code: mfaCode })
                mfaError = error
            }

            if (mfaError) {
                setError(mfaError.message)
                return
            }

            if (signIn.createdSessionId) {
                await setActive({ session: signIn.createdSessionId })
            }

            try { await registerTeacher() } catch { /* non-blocking */ }
            window.location.href = '/'
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Something went wrong'
            setError(message)
        } finally {
            setLoading(false)
        }
    }

    if (mfaVerifying) {
        return (
            <div className="min-h-screen flex" style={{ backgroundColor: 'var(--color-brand-cream)' }}>
                {/* Left Brand Panel */}
                <div
                    className="hidden lg:flex lg:w-[48%] relative overflow-hidden flex-col justify-center p-12"
                    style={{ background: `linear-gradient(165deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 60%, #1A6B5A 100%)` }}
                >
                    <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: `radial-gradient(circle at 2px 2px, rgba(255,255,255,0.5) 1px, transparent 0)`, backgroundSize: '32px 32px' }} />
                    <div className="relative z-10" style={{ animation: 'slideInLeft 0.8s ease-out' }}>
                        <div className="flex items-center gap-3 mb-2">
                            <div className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-lg" style={{ backgroundColor: 'var(--color-brand-accent)' }}>C</div>
                            <span className="text-white text-xl tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>ClassForge</span>
                        </div>
                    </div>
                    <div className="relative z-10 max-w-md" style={{ animation: 'slideInLeft 0.8s ease-out 0.2s both' }}>
                        <h1 className="text-5xl leading-tight text-white mb-6" style={{ fontFamily: 'var(--font-display)' }}>
                            Craft your<br />classes with<br /><span style={{ color: 'var(--color-brand-accent-light)' }}>intelligence.</span>
                        </h1>
                    </div>
                </div>

                {/* Right Panel — MFA */}
                <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
                    <div className="w-full max-w-md" style={{ animation: 'fadeInUp 0.6s ease-out' }}>
                        <div className="mb-8">
                            <h2 className="text-3xl mb-2" style={{ fontFamily: 'var(--font-display)', color: 'var(--color-brand-text)' }}>
                                Two-step verification
                            </h2>
                            <p style={{ color: 'var(--color-brand-muted)', fontSize: '0.95rem' }}>
                                {mfaStrategy === 'totp' && 'Enter the code from your authenticator app'}
                                {mfaStrategy === 'email_code' && <>A verification code was sent to <strong style={{ color: 'var(--color-brand-text)' }}>{email}</strong></>}
                                {mfaStrategy === 'phone_code' && 'Enter the code sent to your phone'}
                                {mfaStrategy === 'backup_code' && 'Enter one of your saved backup codes'}
                            </p>
                        </div>

                        {error && (
                            <div className="mb-4 p-3 rounded-xl text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>
                                {error}
                            </div>
                        )}

                        <form className="space-y-4" onSubmit={handleMfa}>
                            <div>
                                <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--color-brand-text)' }}>
                                    {mfaStrategy === 'totp' ? 'Authenticator Code' : mfaStrategy === 'backup_code' ? 'Backup Code' : 'Verification Code'}
                                </label>
                                <input
                                    type="text"
                                    placeholder={mfaStrategy === 'backup_code' ? 'xxxxxxxx-xxxx' : '6-digit code'}
                                    value={mfaCode}
                                    onChange={(e) => setMfaCode(e.target.value)}
                                    autoFocus
                                    autoComplete="one-time-code"
                                    className="w-full py-3 px-4 rounded-xl border text-sm outline-none transition-all duration-200 text-center tracking-[0.2em] text-lg"
                                    style={{ borderColor: isDark ? '#3a3330' : '#E5DDD4', backgroundColor: isDark ? '#2a2420' : 'white', color: isDark ? '#f0e8e0' : 'var(--color-brand-text)' }}
                                    onFocus={(e) => { e.target.style.borderColor = 'var(--color-brand-accent)'; e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)' }}
                                    onBlur={(e) => { e.target.style.borderColor = '#E5DDD4'; e.target.style.boxShadow = 'none' }}
                                    maxLength={mfaStrategy === 'backup_code' ? 20 : 6}
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={loading || mfaCode.length < 6}
                                className="w-full py-3.5 px-4 rounded-xl text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg hover:-translate-y-px active:translate-y-0 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
                                style={{ background: 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)' }}
                            >
                                {loading ? 'Verifying...' : 'Verify'}
                            </button>
                        </form>

                        {mfaStrategy !== 'backup_code' && (
                            <p className="text-center mt-6 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                                Lost access?{' '}
                                <button
                                    onClick={() => { setMfaStrategy('backup_code'); setMfaCode(''); setError('') }}
                                    className="font-semibold hover:underline"
                                    style={{ color: 'var(--color-brand-accent)' }}
                                >
                                    Use a backup code
                                </button>
                            </p>
                        )}
                        {mfaStrategy === 'backup_code' && (
                            <p className="text-center mt-6 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                                <button
                                    onClick={() => { setMfaStrategy('totp'); setMfaCode(''); setError('') }}
                                    className="font-semibold hover:underline"
                                    style={{ color: 'var(--color-brand-accent)' }}
                                >
                                    Use authenticator app instead
                                </button>
                            </p>
                        )}

                        <p className="text-center mt-3 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                            <button
                                onClick={() => { setMfaVerifying(false); setMfaCode(''); setError('') }}
                                className="font-semibold hover:underline"
                                style={{ color: 'var(--color-brand-warm-gray)' }}
                            >
                                Back to sign in
                            </button>
                        </p>
                    </div>
                </div>
            </div>
        )
    }

    if (verifying) {
        return (
            <div className="min-h-screen flex" style={{ backgroundColor: 'var(--color-brand-cream)' }}>
                {/* Left Brand Panel — same as main view */}
                <div
                    className="hidden lg:flex lg:w-[48%] relative overflow-hidden flex-col justify-center p-12"
                    style={{
                        background: `linear-gradient(165deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 60%, #1A6B5A 100%)`,
                    }}
                >
                    <div className="absolute inset-0 opacity-[0.04]" style={{
                        backgroundImage: `radial-gradient(circle at 2px 2px, rgba(255,255,255,0.5) 1px, transparent 0)`,
                        backgroundSize: '32px 32px',
                    }} />
                    <div className="relative z-10" style={{ animation: 'slideInLeft 0.8s ease-out' }}>
                        <div className="flex items-center gap-3 mb-2">
                            <div
                                className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-lg"
                                style={{ backgroundColor: 'var(--color-brand-accent)' }}
                            >
                                C
                            </div>
                            <span className="text-white text-xl tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
                                ClassForge
                            </span>
                        </div>
                    </div>
                    <div className="relative z-10 max-w-md" style={{ animation: 'slideInLeft 0.8s ease-out 0.2s both' }}>
                        <h1 className="text-5xl leading-tight text-white mb-6" style={{ fontFamily: 'var(--font-display)' }}>
                            Craft your<br />classes with<br />
                            <span style={{ color: 'var(--color-brand-accent-light)' }}>intelligence.</span>
                        </h1>
                    </div>
                </div>

                {/* Right Panel — Verification */}
                <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
                    <div className="w-full max-w-md" style={{ animation: 'fadeInUp 0.6s ease-out' }}>
                        <div className="mb-8">
                            <h2
                                className="text-3xl mb-2"
                                style={{ fontFamily: 'var(--font-display)', color: 'var(--color-brand-text)' }}
                            >
                                Verify your email
                            </h2>
                            <p style={{ color: 'var(--color-brand-muted)', fontSize: '0.95rem' }}>
                                We sent a verification code to <strong style={{ color: 'var(--color-brand-text)' }}>{email}</strong>
                            </p>
                        </div>

                        {error && (
                            <div className="mb-4 p-3 rounded-xl text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>
                                {error}
                            </div>
                        )}

                        <form className="space-y-4" onSubmit={handleVerify}>
                            <div>
                                <label
                                    className="block text-sm font-medium mb-1.5"
                                    style={{ color: 'var(--color-brand-text)' }}
                                >
                                    Verification Code
                                </label>
                                <input
                                    type="text"
                                    placeholder="Enter 6-digit code"
                                    value={verificationCode}
                                    onChange={(e) => setVerificationCode(e.target.value)}
                                    autoFocus
                                    className="w-full py-3 px-4 rounded-xl border text-sm outline-none transition-all duration-200 text-center tracking-[0.3em] text-lg"
                                    style={{
                                        borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                        backgroundColor: isDark ? '#2a2420' : 'white',
                                        color: isDark ? '#f0e8e0' : 'var(--color-brand-text)',
                                    }}
                                    onFocus={(e) => {
                                        e.target.style.borderColor = 'var(--color-brand-accent)'
                                        e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)'
                                    }}
                                    onBlur={(e) => {
                                        e.target.style.borderColor = isDark ? '#3a3330' : '#E5DDD4'
                                        e.target.style.boxShadow = 'none'
                                    }}
                                    maxLength={6}
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={loading || verificationCode.length < 6}
                                className="w-full py-3.5 px-4 rounded-xl text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg hover:-translate-y-px active:translate-y-0 mt-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
                                style={{
                                    background: 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)',
                                }}
                            >
                                {loading ? 'Verifying...' : 'Verify Email'}
                            </button>
                        </form>

                        <p className="text-center mt-6 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                            Didn't receive a code?{' '}
                            <button
                                onClick={handleResendCode}
                                disabled={loading}
                                className="font-semibold hover:underline disabled:opacity-50"
                                style={{ color: 'var(--color-brand-accent)' }}
                            >
                                Resend
                            </button>
                        </p>

                        <p className="text-center mt-3 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                            <button
                                onClick={() => { setVerifying(false); setVerificationCode(''); setError('') }}
                                className="font-semibold hover:underline"
                                style={{ color: 'var(--color-brand-warm-gray)' }}
                            >
                                Back to sign up
                            </button>
                        </p>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen flex" style={{ backgroundColor: 'var(--color-brand-cream)' }}>
            {/* Left Brand Panel */}
            <div
                className="hidden lg:flex lg:w-[48%] relative overflow-hidden flex-col justify-center p-12"
                style={{
                    background: `linear-gradient(165deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 60%, #1A6B5A 100%)`,
                }}
            >
                {/* Decorative elements */}
                <div className="absolute inset-0 opacity-[0.04]" style={{
                    backgroundImage: `radial-gradient(circle at 2px 2px, rgba(255,255,255,0.5) 1px, transparent 0)`,
                    backgroundSize: '32px 32px',
                }} />

                {/* Floating geometric accents */}
                <div
                    className="absolute top-20 right-16 w-48 h-48 rounded-full opacity-10"
                    style={{
                        background: 'var(--color-brand-accent)',
                        filter: 'blur(60px)',
                        animation: 'float 6s ease-in-out infinite',
                    }}
                />
                <div
                    className="absolute bottom-32 left-8 w-32 h-32 rounded-full opacity-8"
                    style={{
                        background: 'var(--color-brand-accent-light)',
                        filter: 'blur(40px)',
                        animation: 'float 8s ease-in-out infinite 1s',
                    }}
                />

                {/* Decorative line pattern */}
                <div className="absolute top-0 right-0 w-px h-full opacity-10" style={{
                    background: 'linear-gradient(to bottom, transparent, var(--color-brand-accent), transparent)',
                }} />

                {/* Logo */}
                <div
                    className="relative z-10"
                    style={{ animation: 'slideInLeft 0.8s ease-out' }}
                >
                    <div className="flex items-center gap-3 mb-2">
                        <div
                            className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-lg"
                            style={{ backgroundColor: 'var(--color-brand-accent)' }}
                        >
                            C
                        </div>
                        <span
                            className="text-white text-xl tracking-tight"
                            style={{ fontFamily: 'var(--font-display)' }}
                        >
                            ClassForge
                        </span>
                    </div>
                </div>

                {/* Main branding content */}
                <div className="relative z-10 max-w-md" style={{ animation: 'slideInLeft 0.8s ease-out 0.2s both' }}>
                    <h1
                        className="text-5xl leading-tight text-white mb-6"
                        style={{ fontFamily: 'var(--font-display)' }}
                    >
                        Craft your
                        <br />
                        classes with
                        <br />
                        <span style={{ color: 'var(--color-brand-accent-light)' }}>
                            intelligence.
                        </span>
                    </h1>
                    <p className="text-base leading-relaxed" style={{ color: 'rgba(255,255,255,0.6)' }}>
                        AI-powered lesson planning, quizzes, presentations, and oral exam
                        analysis — everything an English teacher needs, forged in seconds.
                    </p>
                </div>

            </div>

            {/* Right Form Panel */}
            <div className="flex-1 flex items-center justify-center p-8 lg:p-16">
                <div
                    className="w-full max-w-md"
                    style={{ animation: 'fadeInUp 0.6s ease-out 0.3s both' }}
                >
                    {/* Mobile logo */}
                    <div className="lg:hidden flex items-center gap-3 mb-10">
                        <div
                            className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold"
                            style={{ backgroundColor: 'var(--color-brand-accent)' }}
                        >
                            C
                        </div>
                        <span
                            className="text-xl tracking-tight"
                            style={{ fontFamily: 'var(--font-display)', color: 'var(--color-brand-deep)' }}
                        >
                            ClassForge
                        </span>
                    </div>

                    {/* Header */}
                    <div className="mb-8">
                        <h2
                            className="text-3xl mb-2"
                            style={{
                                fontFamily: 'var(--font-display)',
                                color: 'var(--color-brand-text)',
                            }}
                        >
                            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
                        </h2>
                        <p style={{ color: 'var(--color-brand-muted)', fontSize: '0.95rem' }}>
                            {mode === 'signin'
                                ? 'Sign in to continue to your dashboard'
                                : 'Start creating AI-powered lessons today'}
                        </p>
                    </div>

                    {/* Social Login */}
                    <div className="flex gap-3 mb-6">
                        <button
                            className="flex-1 flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border text-sm font-medium transition-all duration-200 hover:shadow-md hover:-translate-y-px active:translate-y-0"
                            style={{
                                borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                color: 'var(--color-brand-text)',
                                backgroundColor: isDark ? '#1e1a18' : 'white',
                            }}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                            </svg>
                            Google
                        </button>
                        <button
                            className="flex-1 flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border text-sm font-medium transition-all duration-200 hover:shadow-md hover:-translate-y-px active:translate-y-0"
                            style={{
                                borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                color: 'var(--color-brand-text)',
                                backgroundColor: isDark ? '#1e1a18' : 'white',
                            }}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24">
                                <path fill="#00A4EF" d="M1 1h10.5v10.5H1z" />
                                <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
                                <path fill="#FFB900" d="M1 12.5h10.5V23H1z" />
                                <path fill="#F25022" d="M12.5 12.5H23V23H12.5z" />
                            </svg>
                            Microsoft
                        </button>
                    </div>

                    {/* Divider */}
                    <div className="flex items-center gap-4 mb-6">
                        <div className="flex-1 h-px" style={{ backgroundColor: '#E5DDD4' }} />
                        <span className="text-xs uppercase tracking-widest" style={{ color: 'var(--color-brand-muted)' }}>
                            or continue with email
                        </span>
                        <div className="flex-1 h-px" style={{ backgroundColor: '#E5DDD4' }} />
                    </div>

                    {/* Error message */}
                    {error && (
                        <div className="mb-4 p-3 rounded-xl text-sm" style={{ backgroundColor: '#FEE2E2', color: '#991B1B' }}>
                            {error}
                        </div>
                    )}

                    {/* Form */}
                    <form className="space-y-4" onSubmit={handleSubmit}>
                        {mode === 'signup' && (
                            <div style={{ animation: 'fadeInUp 0.3s ease-out' }}>
                                <label
                                    className="block text-sm font-medium mb-1.5"
                                    style={{ color: 'var(--color-brand-text)' }}
                                >
                                    Full Name
                                </label>
                                <input
                                    type="text"
                                    placeholder="Jane Smith"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    className="w-full py-3 px-4 rounded-xl border text-sm outline-none transition-all duration-200"
                                    style={{
                                        borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                        backgroundColor: isDark ? '#2a2420' : 'white',
                                        color: isDark ? '#f0e8e0' : 'var(--color-brand-text)',
                                    }}
                                    onFocus={(e) => {
                                        e.target.style.borderColor = 'var(--color-brand-accent)'
                                        e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)'
                                    }}
                                    onBlur={(e) => {
                                        e.target.style.borderColor = isDark ? '#3a3330' : '#E5DDD4'
                                        e.target.style.boxShadow = 'none'
                                    }}
                                />
                            </div>
                        )}

                        <div>
                            <label
                                className="block text-sm font-medium mb-1.5"
                                style={{ color: 'var(--color-brand-text)' }}
                            >
                                Email
                            </label>
                            <input
                                type="email"
                                placeholder="jane@school.edu"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full py-3 px-4 rounded-xl border text-sm outline-none transition-all duration-200"
                                style={{
                                    borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                    backgroundColor: isDark ? '#2a2420' : 'white', color: isDark ? '#f0e8e0' : 'var(--color-brand-text)',
                                }}
                                onFocus={(e) => {
                                    e.target.style.borderColor = 'var(--color-brand-accent)'
                                    e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)'
                                }}
                                onBlur={(e) => {
                                    e.target.style.borderColor = '#E5DDD4'
                                    e.target.style.boxShadow = 'none'
                                }}
                            />
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label
                                    className="block text-sm font-medium"
                                    style={{ color: 'var(--color-brand-text)' }}
                                >
                                    Password
                                </label>
                                {mode === 'signin' && (
                                    <button
                                        type="button"
                                        className="text-xs font-medium hover:underline"
                                        style={{ color: 'var(--color-brand-accent)' }}
                                    >
                                        Forgot password?
                                    </button>
                                )}
                            </div>
                            <div className="relative">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full py-3 px-4 pr-12 rounded-xl border text-sm outline-none transition-all duration-200"
                                    style={{
                                        borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                        backgroundColor: isDark ? '#2a2420' : 'white',
                                        color: isDark ? '#f0e8e0' : 'var(--color-brand-text)',
                                    }}
                                    onFocus={(e) => {
                                        e.target.style.borderColor = 'var(--color-brand-accent)'
                                        e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)'
                                    }}
                                    onBlur={(e) => {
                                        e.target.style.borderColor = isDark ? '#3a3330' : '#E5DDD4'
                                        e.target.style.boxShadow = 'none'
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-black/5 transition-colors"
                                    style={{ color: 'var(--color-brand-muted)' }}
                                >
                                    {showPassword ? (
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                        </svg>
                                    ) : (
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </div>

                        {mode === 'signup' && (
                            <div style={{ animation: 'fadeInUp 0.3s ease-out 0.1s both' }}>
                                <label
                                    className="block text-sm font-medium mb-1.5"
                                    style={{ color: 'var(--color-brand-text)' }}
                                >
                                    Confirm Password
                                </label>
                                <div className="relative">
                                    <input
                                        type={showConfirm ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="w-full py-3 px-4 pr-12 rounded-xl border text-sm outline-none transition-all duration-200"
                                        style={{
                                            borderColor: isDark ? '#3a3330' : '#E5DDD4',
                                            backgroundColor: isDark ? '#2a2420' : 'white', color: isDark ? '#f0e8e0' : 'var(--color-brand-text)',
                                        }}
                                        onFocus={(e) => {
                                            e.target.style.borderColor = 'var(--color-brand-accent)'
                                            e.target.style.boxShadow = '0 0 0 3px rgba(212, 148, 58, 0.12)'
                                        }}
                                        onBlur={(e) => {
                                            e.target.style.borderColor = isDark ? '#3a3330' : '#E5DDD4'
                                            e.target.style.boxShadow = 'none'
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirm(!showConfirm)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-black/5 transition-colors"
                                        style={{ color: 'var(--color-brand-muted)' }}
                                    >
                                        {showConfirm ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                                                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                                                <line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                        ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Submit */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3.5 px-4 rounded-xl text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg hover:-translate-y-px active:translate-y-0 mt-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
                            style={{
                                background: 'linear-gradient(135deg, var(--color-brand-deep) 0%, var(--color-brand-teal) 100%)',
                            }}
                        >
                            {loading ? 'Loading...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
                        </button>
                    </form>

                    {/* Toggle mode */}
                    <p className="text-center mt-8 text-sm" style={{ color: 'var(--color-brand-muted)' }}>
                        {mode === 'signin' ? "Don't have an account?" : 'Already have an account?'}{' '}
                        <button
                            onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                            className="font-semibold hover:underline"
                            style={{ color: 'var(--color-brand-accent)' }}
                        >
                            {mode === 'signin' ? 'Sign up' : 'Sign in'}
                        </button>
                    </p>

                    {/* Terms */}
                    {mode === 'signup' && (
                        <p
                            className="text-center mt-4 text-xs leading-relaxed"
                            style={{ color: 'var(--color-brand-muted)', animation: 'fadeIn 0.3s ease-out' }}
                        >
                            By creating an account, you agree to our{' '}
                            <a href="#" className="underline hover:no-underline" style={{ color: 'var(--color-brand-warm-gray)' }}>
                                Terms of Service
                            </a>{' '}
                            and{' '}
                            <a href="#" className="underline hover:no-underline" style={{ color: 'var(--color-brand-warm-gray)' }}>
                                Privacy Policy
                            </a>
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

export default Auth
