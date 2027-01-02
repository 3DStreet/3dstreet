/**
 * Localized UI strings for shared components (#1772).
 *
 * Shared components render in the editor AND in the generator/bollardbuddy
 * islands, and only the editor mounts a react-intl IntlProvider — so, like the
 * number/price helpers in `@shared/utils/format`, these strings are resolved
 * framework-free with a small curated table keyed by locale (the same approach
 * as PERIOD_SUFFIX there). The active locale comes from the same `locale`
 * localStorage key the editor persists, falling back to the browser language.
 *
 * These strings are NOT part of the formatjs extraction pipeline (that scans
 * for FormattedMessage/defineMessages and feeds the editor-only catalogs), so
 * translations here are hand-maintained. Keep terminology in sync with the
 * editor catalogs in src/editor/i18n/locales/ (assets: es/pt "recursos",
 * fr "actifs"; geo tokens: es "geotokens", pt "tokens geo", fr "jetons géo").
 *
 * Usage in React components (live-updates when the editor switches language):
 *   const t = useSharedMessages();
 *   <span>{t('openProfile')}</span>
 *
 * Usage in plain modules (resolved per call, e.g. pricing getters):
 *   formatSharedMessage('billedYearly', { total: '$84', period: '/year' })
 */

import { useCallback, useSyncExternalStore } from 'react';
import { getActiveLocale } from '../utils/format';
import { DEFAULT_LOCALE } from './locales';

const SHARED_MESSAGES = {
  // Billing cycle detail (UpgradeModal pricing)
  billedMonthly: {
    en: 'billed monthly',
    es: 'facturado mensualmente',
    'pt-BR': 'cobrado mensalmente',
    fr: 'facturé mensuellement'
  },
  billedYearly: {
    en: 'billed yearly, {total}{period}',
    es: 'facturado anualmente, {total}{period}',
    'pt-BR': 'cobrado anualmente, {total}{period}',
    fr: 'facturé annuellement, {total}{period}'
  },

  // Profile menu (shared dropdown used in the generator + Bollard Buddy)
  manageAccount: {
    en: 'Manage Account',
    es: 'Administrar cuenta',
    'pt-BR': 'Gerenciar conta',
    fr: 'Gérer le compte'
  },
  // Profile menu: the team switcher and its links (docs/settings.md)
  menuSettings: {
    en: 'Settings',
    es: 'Configuración',
    'pt-BR': 'Configurações',
    fr: 'Paramètres'
  },
  menuWorkspace: {
    en: 'Working in',
    es: 'Trabajando en',
    'pt-BR': 'Trabalhando em',
    fr: 'Travailler dans'
  },
  menuPersonal: {
    en: 'Personal',
    es: 'Personal',
    'pt-BR': 'Pessoal',
    fr: 'Personnel'
  },
  menuSwitchError: {
    en: 'Could not switch teams. Try again.',
    es: 'No se pudo cambiar de equipo. Inténtalo de nuevo.',
    'pt-BR': 'Não foi possível trocar de equipe. Tente novamente.',
    fr: "Impossible de changer d'équipe. Réessayez."
  },
  menuPlanFree: { en: 'Free', es: 'Gratis', 'pt-BR': 'Grátis', fr: 'Gratuit' },
  menuRoleOwner: {
    en: 'Owner',
    es: 'Propietario',
    'pt-BR': 'Proprietário',
    fr: 'Propriétaire'
  },
  menuRoleAdmin: {
    en: 'Manager',
    es: 'Gestor',
    'pt-BR': 'Gerente',
    fr: 'Gestionnaire'
  },
  menuRoleMember: {
    en: 'Member',
    es: 'Miembro',
    'pt-BR': 'Membro',
    fr: 'Membre'
  },
  menuRoleViewer: {
    en: 'Viewer',
    es: 'Lector',
    'pt-BR': 'Leitor',
    fr: 'Lecteur'
  },
  logOut: {
    en: 'Log Out',
    es: 'Cerrar sesión',
    'pt-BR': 'Sair',
    fr: 'Se déconnecter'
  },
  loadingUsername: {
    en: 'Loading username…',
    es: 'Cargando nombre de usuario…',
    'pt-BR': 'Carregando nome de usuário…',
    fr: "Chargement du nom d'utilisateur…"
  },
  notSignedIn: {
    en: 'Not signed in',
    es: 'Sesión no iniciada',
    'pt-BR': 'Não conectado',
    fr: 'Non connecté'
  },
  signInOrCreateAccount: {
    en: 'Sign in or create account',
    es: 'Inicia sesión o crea una cuenta',
    'pt-BR': 'Entrar ou criar conta',
    fr: 'Se connecter ou créer un compte'
  },
  language: {
    en: 'Language',
    es: 'Idioma',
    'pt-BR': 'Idioma',
    fr: 'Langue'
  },
  // Shown in the confirm-before-reload dialog when switching language in an app
  // that reloads to apply it (the generator). {from}/{to} are language endonyms
  // and are never translated. The dialog renders this in BOTH the current and
  // the requested language.
  reloadLanguageConfirm: {
    en: 'Reload to switch language from {from} to {to}?',
    es: '¿Recargar para cambiar el idioma de {from} a {to}?',
    'pt-BR': 'Recarregar para mudar o idioma de {from} para {to}?',
    fr: 'Recharger pour changer la langue de {from} à {to} ?'
  },
  cancel: {
    en: 'Cancel',
    es: 'Cancelar',
    'pt-BR': 'Cancelar',
    fr: 'Annuler'
  },
  reload: {
    en: 'Reload',
    es: 'Recargar',
    'pt-BR': 'Recarregar',
    fr: 'Recharger'
  },

  // ProfileButton tooltips
  openProfile: {
    en: 'Open profile',
    es: 'Abrir perfil',
    'pt-BR': 'Abrir perfil',
    fr: 'Ouvrir le profil'
  },
  signIn: {
    en: 'Sign in',
    es: 'Iniciar sesión',
    'pt-BR': 'Fazer login',
    fr: 'Se connecter'
  },

  // Token labels + details hover card
  geoTokens: {
    en: 'Geo Tokens',
    es: 'Geotokens',
    'pt-BR': 'Tokens Geo',
    fr: 'Jetons géo'
  },
  aiGenerationTokens: {
    en: 'AI Generation Tokens',
    es: 'Tokens de generación IA',
    'pt-BR': 'Tokens de geração de IA',
    fr: 'Jetons de génération IA'
  },
  geoTokensDescription: {
    en: 'Used for geospatial features like 3D map tiles and location services.',
    es: 'Se usan para funciones geoespaciales como mosaicos de mapas 3D y servicios de ubicación.',
    'pt-BR':
      'Usados para recursos geoespaciais como blocos de mapa 3D e serviços de localização.',
    fr: 'Utilisés pour les fonctions géospatiales comme les tuiles de carte 3D et les services de localisation.'
  },
  genTokensDescription: {
    en: 'Used for AI-powered image and video generation.',
    es: 'Se usan para la generación de imágenes y videos con IA.',
    'pt-BR': 'Usados para geração de imagens e vídeos com IA.',
    fr: "Utilisés pour la génération d'images et de vidéos par IA."
  },
  currentBalance: {
    en: 'Current Balance:',
    es: 'Saldo actual:',
    'pt-BR': 'Saldo atual:',
    fr: 'Solde actuel :'
  },
  outOfTokensWarning: {
    en: 'You are out of {tokenLabel}!',
    es: '¡Te quedaste sin {tokenLabel}!',
    'pt-BR': 'Você ficou sem {tokenLabel}!',
    fr: "Vous n'avez plus de {tokenLabel} !"
  },
  lowTokensWarning: {
    en: 'You are running low on {tokenLabel}!',
    es: '¡Te quedan pocos {tokenLabel}!',
    'pt-BR': 'Seus {tokenLabel} estão acabando!',
    fr: 'Il ne vous reste presque plus de {tokenLabel} !'
  },
  getMoreTokens: {
    en: 'Get More Tokens',
    es: 'Obtener más tokens',
    'pt-BR': 'Obter mais tokens',
    fr: 'Obtenir plus de jetons'
  },
  tokenUsage: {
    en: 'Token Usage:',
    es: 'Uso de tokens:',
    'pt-BR': 'Uso de tokens:',
    fr: 'Utilisation des jetons :'
  },
  tipMapTile: {
    en: '1 token = 1 map tile request',
    es: '1 token = 1 solicitud de mosaico de mapa',
    'pt-BR': '1 token = 1 solicitação de bloco de mapa',
    fr: '1 jeton = 1 requête de tuile de carte'
  },
  tipLocationServices: {
    en: 'Location services use tokens',
    es: 'Los servicios de ubicación usan tokens',
    'pt-BR': 'Serviços de localização usam tokens',
    fr: 'Les services de localisation utilisent des jetons'
  },
  tipGeospatialFeatures: {
    en: 'Geospatial features require tokens',
    es: 'Las funciones geoespaciales requieren tokens',
    'pt-BR': 'Recursos geoespaciais exigem tokens',
    fr: 'Les fonctions géospatiales nécessitent des jetons'
  },

  // BuyTokensModal — one-time token pack purchases (#1374). Pack names
  // (Starter/Standard/Power) are deliberately untranslated, same as the
  // Pro/Max tier names.
  buyTokensTitle: {
    en: 'Buy More Tokens',
    es: 'Comprar más tokens',
    'pt-BR': 'Comprar mais tokens',
    fr: 'Acheter plus de jetons'
  },
  buyTokensSubtitle: {
    en: 'One-time token packs for your AI generations.',
    es: 'Paquetes de tokens de pago único para tus generaciones con IA.',
    'pt-BR': 'Pacotes de tokens de compra única para suas gerações com IA.',
    fr: 'Des packs de jetons à achat unique pour vos générations IA.'
  },
  buyTokensSignInPrompt: {
    en: 'Sign in to purchase tokens.',
    es: 'Inicia sesión para comprar tokens.',
    'pt-BR': 'Faça login para comprar tokens.',
    fr: 'Connectez-vous pour acheter des jetons.'
  },
  // Sign-in dialog (SignInModal) and its errors
  signInToGenerateImages: {
    en: 'Generate images with AI using your 3DStreet account.',
    es: 'Genera imágenes con IA con tu cuenta de 3DStreet.',
    'pt-BR': 'Gere imagens com IA usando sua conta 3DStreet.',
    fr: 'Générez des images par IA avec votre compte 3DStreet.'
  },
  continueWithProvider: {
    en: 'Continue with {provider}',
    es: 'Continuar con {provider}',
    'pt-BR': 'Continuar com {provider}',
    fr: 'Continuer avec {provider}'
  },
  signInLastUsed: {
    en: 'Last used',
    es: 'Último usado',
    'pt-BR': 'Último usado',
    fr: 'Dernier utilisé'
  },
  signInPreparing: {
    en: 'Preparing sign-in…',
    es: 'Preparando el inicio de sesión…',
    'pt-BR': 'Preparando o login…',
    fr: 'Préparation de la connexion…'
  },
  signInSuccess: {
    en: 'Signed in with {provider}',
    es: 'Sesión iniciada con {provider}',
    'pt-BR': 'Login feito com {provider}',
    fr: 'Connecté avec {provider}'
  },
  signInErrorOtherProvider: {
    en: 'Your email is already used with a different sign-in option. {provider} can’t be used for it: try one of the others.',
    es: 'Tu correo ya se usa con otra opción de inicio de sesión. No se puede usar {provider}: prueba con otra.',
    'pt-BR':
      'Seu e-mail já é usado com outra opção de login. Não é possível usar {provider}: tente outra.',
    fr: 'Votre adresse e-mail est déjà associée à un autre mode de connexion. {provider} ne peut pas être utilisé : essayez une autre option.'
  },
  signInErrorDomain: {
    en: 'Sign-in isn’t available on this deployment. This is a community or self-hosted build of 3DStreet. For cloud services use the official site (3dstreet.app).',
    es: 'El inicio de sesión no está disponible en esta instalación. Es una versión comunitaria o autoalojada de 3DStreet. Para los servicios en la nube, usa el sitio oficial (3dstreet.app).',
    'pt-BR':
      'O login não está disponível nesta instalação. Esta é uma versão comunitária ou auto-hospedada do 3DStreet. Para os serviços em nuvem, use o site oficial (3dstreet.app).',
    fr: 'La connexion n’est pas disponible sur ce déploiement. Il s’agit d’une version communautaire ou auto-hébergée de 3DStreet. Pour les services cloud, utilisez le site officiel (3dstreet.app).'
  },
  signInErrorPopupBlocked: {
    en: 'Your browser blocked the sign-in window. Please click the sign-in button again. If it keeps happening, allow pop-ups for this site.',
    es: 'Tu navegador bloqueó la ventana de inicio de sesión. Vuelve a hacer clic en el botón. Si sigue ocurriendo, permite las ventanas emergentes en este sitio.',
    'pt-BR':
      'Seu navegador bloqueou a janela de login. Clique no botão novamente. Se continuar acontecendo, permita pop-ups neste site.',
    fr: 'Votre navigateur a bloqué la fenêtre de connexion. Cliquez à nouveau sur le bouton. Si le problème persiste, autorisez les fenêtres pop-up pour ce site.'
  },
  signInErrorUnexpected: {
    en: 'Couldn’t sign in with {provider}: {error}',
    es: 'No se pudo iniciar sesión con {provider}: {error}',
    'pt-BR': 'Não foi possível fazer login com {provider}: {error}',
    fr: 'Impossible de se connecter avec {provider} : {error}'
  },
  // Email-link sign-in (#2193)
  emailSignInOr: {
    en: 'or',
    es: 'o',
    'pt-BR': 'ou',
    fr: 'ou'
  },
  emailSignInLabel: {
    en: 'Email address',
    es: 'Correo electrónico',
    'pt-BR': 'Endereço de e-mail',
    fr: 'Adresse e-mail'
  },
  emailSignInSend: {
    en: 'Send sign-in link',
    es: 'Enviar enlace de acceso',
    'pt-BR': 'Enviar link de acesso',
    fr: 'Envoyer un lien de connexion'
  },
  emailSignInCheckTitle: {
    en: 'Check your email',
    es: 'Revisa tu correo',
    'pt-BR': 'Verifique seu e-mail',
    fr: 'Consultez vos e-mails'
  },
  emailSignInSentTo: {
    en: 'We sent a sign-in link to {email}. Open it to finish signing in.',
    es: 'Enviamos un enlace de acceso a {email}. Ábrelo para terminar de iniciar sesión.',
    'pt-BR':
      'Enviamos um link de acesso para {email}. Abra-o para concluir o login.',
    fr: 'Nous avons envoyé un lien de connexion à {email}. Ouvrez-le pour terminer la connexion.'
  },
  emailSignInKeepOpen: {
    en: 'Keep this tab open: once you’re signed in, it continues where you left off. Nothing after a few minutes? Check your spam folder.',
    es: 'Mantén esta pestaña abierta: cuando inicies sesión, continuará donde lo dejaste. ¿No llega nada en unos minutos? Mira en la carpeta de spam.',
    'pt-BR':
      'Mantenha esta aba aberta: depois do login, ela continua de onde você parou. Nada após alguns minutos? Veja a pasta de spam.',
    fr: 'Gardez cet onglet ouvert : une fois connecté, vous reprendrez là où vous en étiez. Rien après quelques minutes ? Vérifiez vos spams.'
  },
  emailSignInResend: {
    en: 'Resend link',
    es: 'Reenviar enlace',
    'pt-BR': 'Reenviar link',
    fr: 'Renvoyer le lien'
  },
  emailSignInResendIn: {
    en: 'Resend link in {seconds} s',
    es: 'Reenviar enlace en {seconds} s',
    'pt-BR': 'Reenviar link em {seconds} s',
    fr: 'Renvoyer le lien dans {seconds} s'
  },
  emailSignInOtherOptions: {
    en: 'Use a different email or option',
    es: 'Usar otro correo u otra opción',
    'pt-BR': 'Usar outro e-mail ou opção',
    fr: 'Utiliser une autre adresse ou option'
  },
  emailSignInFinishing: {
    en: 'Signing you in…',
    es: 'Iniciando sesión…',
    'pt-BR': 'Fazendo login…',
    fr: 'Connexion en cours…'
  },
  emailSignInConfirmTitle: {
    en: 'Confirm your email',
    es: 'Confirma tu correo',
    'pt-BR': 'Confirme seu e-mail',
    fr: 'Confirmez votre adresse e-mail'
  },
  emailSignInConfirm: {
    en: 'Enter the address the sign-in link was sent to.',
    es: 'Escribe la dirección a la que se envió el enlace de acceso.',
    'pt-BR': 'Digite o endereço para o qual o link de acesso foi enviado.',
    fr: 'Saisissez l’adresse à laquelle le lien de connexion a été envoyé.'
  },
  emailSignInFinish: {
    en: 'Sign in',
    es: 'Iniciar sesión',
    'pt-BR': 'Entrar',
    fr: 'Se connecter'
  },
  emailSignInDoneTitle: {
    en: 'You’re signed in',
    es: 'Sesión iniciada',
    'pt-BR': 'Você entrou',
    fr: 'Vous êtes connecté'
  },
  emailSignInDone: {
    en: 'If you were working on a scene, it’s still open in your other tab, and you can close this one.',
    es: 'Si estabas trabajando en una escena, sigue abierta en tu otra pestaña y puedes cerrar esta.',
    'pt-BR':
      'Se você estava trabalhando em uma cena, ela continua aberta na outra aba, e você pode fechar esta.',
    fr: 'Si vous travailliez sur une scène, elle est toujours ouverte dans votre autre onglet et vous pouvez fermer celui-ci.'
  },
  emailSignInContinueHere: {
    en: 'Continue here',
    es: 'Continuar aquí',
    'pt-BR': 'Continuar aqui',
    fr: 'Continuer ici'
  },
  emailSignInSuccess: {
    en: 'Signed in with email',
    es: 'Sesión iniciada con correo electrónico',
    'pt-BR': 'Login feito com e-mail',
    fr: 'Connecté par e-mail'
  },
  emailSignInErrorEmail: {
    en: 'That email address doesn’t look right. Check it and try again.',
    es: 'Esa dirección de correo no parece correcta. Revísala e inténtalo de nuevo.',
    'pt-BR':
      'Esse endereço de e-mail não parece correto. Verifique e tente novamente.',
    fr: 'Cette adresse e-mail semble incorrecte. Vérifiez-la et réessayez.'
  },
  emailSignInErrorLink: {
    en: 'This sign-in link has expired or was already used. Get a new one below.',
    es: 'Este enlace de acceso ha caducado o ya se usó. Pide uno nuevo abajo.',
    'pt-BR':
      'Este link de acesso expirou ou já foi usado. Peça um novo abaixo.',
    fr: 'Ce lien de connexion a expiré ou a déjà été utilisé. Demandez-en un nouveau ci-dessous.'
  },
  emailSignInErrorTooMany: {
    en: 'Too many sign-in emails right now. Wait a while and try again, or use another option.',
    es: 'Hay demasiados correos de acceso en este momento. Espera un rato e inténtalo de nuevo, o usa otra opción.',
    'pt-BR':
      'Há muitos e-mails de acesso no momento. Aguarde um pouco e tente novamente, ou use outra opção.',
    fr: 'Trop d’e-mails de connexion pour le moment. Patientez un peu et réessayez, ou utilisez une autre option.'
  },
  emailSignInErrorDisabled: {
    en: 'This account has been disabled.',
    es: 'Esta cuenta está inhabilitada.',
    'pt-BR': 'Esta conta foi desativada.',
    fr: 'Ce compte a été désactivé.'
  },
  emailSignInErrorUnexpected: {
    en: 'Couldn’t sign in by email: {error}',
    es: 'No se pudo iniciar sesión por correo: {error}',
    'pt-BR': 'Não foi possível fazer login por e-mail: {error}',
    fr: 'Impossible de se connecter par e-mail : {error}'
  },

  signInToCloud: {
    en: 'Sign in to 3DStreet Cloud',
    es: 'Iniciar sesión en 3DStreet Cloud',
    'pt-BR': 'Entrar no 3DStreet Cloud',
    fr: 'Se connecter à 3DStreet Cloud'
  },
  buyTokensPaidPlanOnly: {
    en: 'Token packs are available on Pro and Max plans. Upgrade to get a monthly token allowance plus the option to buy more anytime.',
    es: 'Los paquetes de tokens están disponibles en los planes Pro y Max. Mejora tu plan para obtener una asignación mensual de tokens y la opción de comprar más en cualquier momento.',
    'pt-BR':
      'Os pacotes de tokens estão disponíveis nos planos Pro e Max. Faça upgrade para receber uma cota mensal de tokens e a opção de comprar mais a qualquer momento.',
    fr: "Les packs de jetons sont disponibles avec les forfaits Pro et Max. Passez à un forfait supérieur pour obtenir une allocation mensuelle de jetons et la possibilité d'en acheter davantage à tout moment."
  },
  upgradeToPro: {
    en: 'Upgrade to Pro',
    es: 'Mejorar a Pro',
    'pt-BR': 'Fazer upgrade para o Pro',
    fr: 'Passer à Pro'
  },
  buyTokensOneTime: {
    en: 'one-time',
    es: 'pago único',
    'pt-BR': 'pagamento único',
    fr: 'paiement unique'
  },
  buyTokensPackTokens: {
    en: '{tokens} AI tokens',
    es: '{tokens} tokens de IA',
    'pt-BR': '{tokens} tokens de IA',
    fr: '{tokens} jetons IA'
  },
  buyTokensBuyCta: {
    en: 'Buy {name}',
    es: 'Comprar {name}',
    'pt-BR': 'Comprar {name}',
    fr: 'Acheter {name}'
  },
  buy: {
    en: 'Buy',
    es: 'Comprar',
    'pt-BR': 'Comprar',
    fr: 'Acheter'
  },
  buyTokensUnavailable: {
    en: 'Token packs are not available yet on this deployment. Please check back soon.',
    es: 'Los paquetes de tokens aún no están disponibles en esta versión. Vuelve pronto.',
    'pt-BR':
      'Os pacotes de tokens ainda não estão disponíveis nesta versão. Volte em breve.',
    fr: 'Les packs de jetons ne sont pas encore disponibles sur ce déploiement. Revenez bientôt.'
  },
  buyTokensCheckoutTitle: {
    en: 'Complete your purchase',
    es: 'Completa tu compra',
    'pt-BR': 'Conclua sua compra',
    fr: 'Finalisez votre achat'
  },
  buyTokensSuccessTitle: {
    en: 'Tokens Added!',
    es: '¡Tokens añadidos!',
    'pt-BR': 'Tokens adicionados!',
    fr: 'Jetons ajoutés !'
  },
  buyTokensSuccessMessage: {
    en: '{tokens} tokens are now on your account.',
    es: '{tokens} tokens ya están en tu cuenta.',
    'pt-BR': '{tokens} tokens já estão na sua conta.',
    fr: '{tokens} jetons ont été ajoutés à votre compte.'
  },
  // ProjectPassModal — one-time time-boxed Pro pass (#1922), opened by the
  // #project-pass deep link. `projectPassName` is the product's display name:
  // rename the pass here only.
  projectPassName: {
    en: 'Project Pass',
    es: 'Pase de Proyecto',
    'pt-BR': 'Passe de Projeto',
    fr: 'Pass Projet'
  },
  projectPassSubtitle: {
    en: '{months} months of 3DStreet Pro for one payment. No subscription, no auto-renewal.',
    es: '{months} meses de 3DStreet Pro con un solo pago. Sin suscripción ni renovación automática.',
    'pt-BR':
      '{months} meses de 3DStreet Pro com um único pagamento. Sem assinatura e sem renovação automática.',
    fr: '{months} mois de 3DStreet Pro en un seul paiement. Sans abonnement ni renouvellement automatique.'
  },
  projectPassFeatPro: {
    en: 'All Pro features for {days} days',
    es: 'Todas las funciones Pro durante {days} días',
    'pt-BR': 'Todos os recursos Pro por {days} dias',
    fr: 'Toutes les fonctionnalités Pro pendant {days} jours'
  },
  projectPassFeatTokens: {
    en: '{tokens} AI tokens up front, yours to keep',
    es: '{tokens} tokens de IA por adelantado, sin vencimiento',
    'pt-BR': '{tokens} tokens de IA antecipados, que não expiram',
    fr: "{tokens} jetons IA d'emblée, qui n'expirent pas"
  },
  projectPassFeatExports: {
    en: 'Watermark-free downloads, unlimited geospatial maps and custom model uploads',
    es: 'Descargas sin marca de agua, mapas geoespaciales ilimitados y carga de modelos personalizados',
    'pt-BR':
      "Downloads sem marca d'água, mapas geoespaciais ilimitados e upload de modelos personalizados",
    fr: 'Téléchargements sans filigrane, cartes géospatiales illimitées et import de modèles personnalisés'
  },
  projectPassFeatKeep: {
    en: 'When it ends you return to the free plan. Your scenes and files stay.',
    es: 'Al terminar vuelves al plan gratuito. Tus escenas y archivos se conservan.',
    'pt-BR':
      'Quando terminar, você volta ao plano gratuito. Suas cenas e arquivos continuam salvos.',
    fr: 'À la fin, vous revenez au forfait gratuit. Vos scènes et fichiers sont conservés.'
  },
  projectPassSignInPrompt: {
    en: 'Sign in or create a free account to buy the pass.',
    es: 'Inicia sesión o crea una cuenta gratuita para comprar el pase.',
    'pt-BR': 'Entre ou crie uma conta gratuita para comprar o passe.',
    fr: 'Connectez-vous ou créez un compte gratuit pour acheter le pass.'
  },
  projectPassActiveLead: {
    en: 'You have an active pass.',
    es: 'Tienes un pase activo.',
    'pt-BR': 'Você tem um passe ativo.',
    fr: 'Vous avez un pass actif.'
  },
  projectPassActiveUntil: {
    en: 'It runs until {date}. Buying another adds {days} days.',
    es: 'Dura hasta el {date}. Si compras otro, se suman {days} días.',
    'pt-BR': 'Ele vale até {date}. Comprar outro adiciona {days} dias.',
    fr: "Il est valable jusqu'au {date}. En acheter un autre ajoute {days} jours."
  },
  projectPassSubscriberNote: {
    en: 'You already have Pro through your subscription. This pass adds {tokens} AI tokens now, and keeps Pro for {days} days if you cancel.',
    es: 'Ya tienes Pro con tu suscripción. Este pase añade {tokens} tokens de IA ahora y mantiene Pro durante {days} días si cancelas.',
    'pt-BR':
      'Você já tem o Pro pela sua assinatura. Este passe adiciona {tokens} tokens de IA agora e mantém o Pro por {days} dias se você cancelar.',
    fr: 'Vous avez déjà Pro avec votre abonnement. Ce pass ajoute {tokens} jetons IA maintenant et garde Pro pendant {days} jours si vous résiliez.'
  },
  projectPassTeamNote: {
    en: 'You already have Pro through {source}. A pass would only add {tokens} AI tokens.',
    es: 'Ya tienes Pro a través de {source}. Un pase solo añadiría {tokens} tokens de IA.',
    'pt-BR':
      'Você já tem o Pro por meio de {source}. Um passe só adicionaria {tokens} tokens de IA.',
    fr: 'Vous avez déjà Pro grâce à {source}. Un pass ajouterait seulement {tokens} jetons IA.'
  },
  projectPassSeeTokenPacks: {
    en: 'Just need tokens? See token packs',
    es: '¿Solo necesitas tokens? Ver paquetes de tokens',
    'pt-BR': 'Só precisa de tokens? Ver pacotes de tokens',
    fr: 'Besoin de jetons uniquement ? Voir les packs de jetons'
  },
  projectPassBuyCta: {
    en: 'Buy {name}',
    es: 'Comprar {name}',
    'pt-BR': 'Comprar {name}',
    fr: 'Acheter {name}'
  },
  projectPassUnavailable: {
    en: 'The pass is not available yet on this deployment. Please check back soon.',
    es: 'El pase aún no está disponible en esta versión. Vuelve pronto.',
    'pt-BR': 'O passe ainda não está disponível nesta versão. Volte em breve.',
    fr: "Le pass n'est pas encore disponible sur ce déploiement. Revenez bientôt."
  },
  projectPassSuccessTitle: {
    en: 'Pro is unlocked!',
    es: '¡Pro está desbloqueado!',
    'pt-BR': 'O Pro está desbloqueado!',
    fr: 'Pro est débloqué !'
  },
  projectPassSuccessMessage: {
    en: 'You have Pro until {date}, and {tokens} AI tokens were added to your account.',
    es: 'Tienes Pro hasta el {date} y se añadieron {tokens} tokens de IA a tu cuenta.',
    'pt-BR':
      'Você tem o Pro até {date}, e {tokens} tokens de IA foram adicionados à sua conta.',
    fr: "Vous avez Pro jusqu'au {date}, et {tokens} jetons IA ont été ajoutés à votre compte."
  },
  // RedeemPassModal — redeem a Project Pass code someone else paid for
  // (#1922 follow-up), opened by the #redeem?code= deep link.
  redeemPassTitle: {
    en: 'Redeem your {name}',
    es: 'Canjea tu {name}',
    'pt-BR': 'Resgate seu {name}',
    fr: 'Utilisez votre {name}'
  },
  redeemPassSubtitle: {
    en: 'Your code unlocks {days} days of 3DStreet Pro and {tokens} AI tokens. Your days start when you redeem.',
    es: 'Tu código desbloquea {days} días de 3DStreet Pro y {tokens} tokens de IA. Los días empiezan a contar cuando lo canjeas.',
    'pt-BR':
      'Seu código desbloqueia {days} dias de 3DStreet Pro e {tokens} tokens de IA. Os dias começam a contar quando você resgata.',
    fr: "Votre code débloque {days} jours de 3DStreet Pro et {tokens} jetons IA. Les jours commencent à courir quand vous l'utilisez."
  },
  redeemPassSignInPrompt: {
    en: 'Sign in or create a free account to redeem your code.',
    es: 'Inicia sesión o crea una cuenta gratuita para canjear tu código.',
    'pt-BR': 'Entre ou crie uma conta gratuita para resgatar seu código.',
    fr: 'Connectez-vous ou créez un compte gratuit pour utiliser votre code.'
  },
  redeemPassCodeLabel: {
    en: 'Code',
    es: 'Código',
    'pt-BR': 'Código',
    fr: 'Code'
  },
  redeemPassCta: {
    en: 'Redeem',
    es: 'Canjear',
    'pt-BR': 'Resgatar',
    fr: 'Valider'
  },
  redeemPassRedeeming: {
    en: 'Redeeming…',
    es: 'Canjeando…',
    'pt-BR': 'Resgatando…',
    fr: 'Validation…'
  },
  redeemPassFromLine: {
    en: '{from} sent you this pass.',
    es: '{from} te envió este pase.',
    'pt-BR': '{from} enviou este passe para você.',
    fr: '{from} vous a envoyé ce pass.'
  },
  redeemPassAlreadyRedeemedTitle: {
    en: 'Already redeemed',
    es: 'Ya canjeado',
    'pt-BR': 'Já resgatado',
    fr: 'Déjà utilisé'
  },
  redeemPassAlreadyRedeemed: {
    en: 'You already redeemed this code, so nothing has changed. You have Pro until {date}.',
    es: 'Ya canjeaste este código, así que no ha cambiado nada. Tienes Pro hasta el {date}.',
    'pt-BR':
      'Você já resgatou este código, então nada mudou. Você tem o Pro até {date}.',
    fr: "Vous avez déjà utilisé ce code, rien n'a donc changé. Vous avez Pro jusqu'au {date}."
  },
  redeemPassErrorInvalid: {
    en: 'That code is not valid. Check it and try again.',
    es: 'Ese código no es válido. Revísalo e inténtalo de nuevo.',
    'pt-BR': 'Esse código não é válido. Confira e tente novamente.',
    fr: "Ce code n'est pas valide. Vérifiez-le et réessayez."
  },
  redeemPassErrorExpired: {
    en: 'That code has expired or is no longer active.',
    es: 'Ese código venció o ya no está activo.',
    'pt-BR': 'Esse código expirou ou não está mais ativo.',
    fr: "Ce code a expiré ou n'est plus actif."
  },
  redeemPassErrorExhausted: {
    en: 'That code has already been used the maximum number of times. Ask whoever shared it with you.',
    es: 'Ese código ya alcanzó su número máximo de usos. Consulta a quien te lo compartió.',
    'pt-BR':
      'Esse código já atingiu o número máximo de usos. Fale com quem o compartilhou com você.',
    fr: "Ce code a déjà été utilisé le nombre maximal de fois. Contactez la personne qui vous l'a transmis."
  },
  redeemPassErrorAlreadyPro: {
    en: "You already have 3DStreet Pro, so you don't need this pass. Please pass the code on to someone who doesn't have Pro.",
    es: 'Ya tienes 3DStreet Pro, así que no necesitas este pase. Comparte el código con alguien que no tenga Pro.',
    'pt-BR':
      'Você já tem o 3DStreet Pro, então não precisa deste passe. Compartilhe o código com alguém que não tenha o Pro.',
    fr: "Vous avez déjà 3DStreet Pro, vous n'avez donc pas besoin de ce pass. Transmettez le code à quelqu'un qui n'a pas Pro."
  },
  redeemPassErrorGeneric: {
    en: 'Something went wrong redeeming your code. Please try again.',
    es: 'Algo salió mal al canjear tu código. Inténtalo de nuevo.',
    'pt-BR': 'Algo deu errado ao resgatar seu código. Tente novamente.',
    fr: "Une erreur s'est produite lors de la validation de votre code. Veuillez réessayer."
  },
  back: {
    en: 'Back',
    es: 'Atrás',
    'pt-BR': 'Voltar',
    fr: 'Retour'
  },
  close: {
    en: 'Close',
    es: 'Cerrar',
    'pt-BR': 'Fechar',
    fr: 'Fermer'
  },
  done: {
    en: 'Done',
    es: 'Listo',
    'pt-BR': 'Concluído',
    fr: 'Terminé'
  },

  // Plan feature lines — shared pool referenced by id from UpgradeModal's
  // default list and the paywallSurfaces registry (featureIds arrays).
  featTokensMonthly: {
    en: '{tokens} AI generation tokens / month',
    es: '{tokens} tokens de generación IA al mes',
    'pt-BR': '{tokens} tokens de geração de IA por mês',
    fr: '{tokens} jetons de génération IA par mois'
  },
  featWatermark: {
    en: 'Download JPEG snapshots without watermark',
    es: 'Descarga instantáneas JPEG sin marca de agua',
    'pt-BR': "Baixe instantâneos JPEG sem marca d'água",
    fr: 'Téléchargez des instantanés JPEG sans filigrane'
  },
  featPrivateScenes: {
    en: 'Private scenes only you can open',
    es: 'Escenas privadas que solo tú puedes abrir',
    'pt-BR': 'Cenas privadas que só você pode abrir',
    fr: 'Scènes privées que vous seul pouvez ouvrir'
  },
  featAssistantSteps: {
    en: '125 AI assistant steps a day (500 with Max)',
    es: '125 pasos del asistente de IA al día (500 con Max)',
    'pt-BR': '125 passos do assistente de IA por dia (500 com o Max)',
    fr: "125 étapes de l'assistant IA par jour (500 avec Max)"
  },
  featGeoUnlimited: {
    en: 'Unlimited geospatial maps & location changes',
    es: 'Mapas geoespaciales y cambios de ubicación ilimitados',
    'pt-BR': 'Mapas geoespaciais e mudanças de localização ilimitados',
    fr: 'Cartes géospatiales et changements de lieu illimités'
  },
  featHdRenders: {
    en: 'HD renders, AR-ready glTF & video export',
    es: 'Renders HD, glTF listo para RA y exportación de video',
    'pt-BR': 'Renders em HD, glTF pronto para RA e exportação de vídeo',
    fr: 'Rendus HD, glTF prêt pour la RA et export vidéo'
  },
  featCustomModels: {
    en: 'Import custom 3D models & SVG / glTF files',
    es: 'Importa modelos 3D personalizados y archivos SVG / glTF',
    'pt-BR': 'Importe modelos 3D personalizados e arquivos SVG / glTF',
    fr: 'Importez des modèles 3D personnalisés et des fichiers SVG / glTF'
  },
  featGlbExport: {
    en: 'GLB glTF & AR Ready GLB export',
    es: 'Exportación GLB glTF y GLB listo para RA',
    'pt-BR': 'Exportação GLB glTF e GLB pronto para RA',
    fr: 'Export GLB glTF et GLB prêt pour la RA'
  },
  featDxfExport: {
    en: 'DXF plan view export for AutoCAD & CAD tools',
    es: 'Exportación de plano DXF para AutoCAD y herramientas CAD',
    'pt-BR': 'Exportação de planta DXF para AutoCAD e ferramentas CAD',
    fr: 'Export de plan DXF pour AutoCAD et outils CAO'
  },
  featPdfDxfExport: {
    en: 'PDF & DXF plan view export',
    es: 'Exportación de planos en PDF y DXF',
    'pt-BR': 'Exportação de plantas em PDF e DXF',
    fr: 'Export de plans PDF et DXF'
  },
  featStorage5gb: {
    en: '5 GB custom model & asset storage',
    es: '5 GB de almacenamiento para modelos y recursos personalizados',
    'pt-BR': '5 GB de armazenamento para modelos e recursos personalizados',
    fr: '5 Go de stockage pour modèles et actifs personnalisés'
  },

  // UpgradeModal chrome
  unlockToolkit: {
    en: 'Unlock the full 3DStreet toolkit.',
    es: 'Desbloquea todas las herramientas de 3DStreet.',
    'pt-BR': 'Desbloqueie todas as ferramentas do 3DStreet.',
    fr: 'Débloquez tous les outils de 3DStreet.'
  },
  billingMonthly: {
    en: 'Monthly',
    es: 'Mensual',
    'pt-BR': 'Mensal',
    fr: 'Mensuel'
  },
  billingYearly: {
    en: 'Yearly',
    es: 'Anual',
    'pt-BR': 'Anual',
    fr: 'Annuel'
  },
  savePill: {
    en: 'Save 30% on Pro',
    es: 'Ahorra 30% en Pro',
    'pt-BR': 'Economize 30% no Pro',
    fr: 'Économisez 30 % sur Pro'
  },
  maxMonthlyOnly: {
    en: 'Max is now billed monthly. Yearly billing is available for Pro.',
    es: 'Max ahora se factura mensualmente. La facturación anual está disponible para Pro.',
    'pt-BR':
      'O Max agora é cobrado mensalmente. A cobrança anual está disponível para o Pro.',
    fr: 'Max est désormais facturé mensuellement. La facturation annuelle est disponible pour Pro.'
  },
  cancelAnytime: {
    en: 'Cancel anytime',
    es: 'Cancela cuando quieras',
    'pt-BR': 'Cancele quando quiser',
    fr: 'Annulez à tout moment'
  },
  signInToUpgrade: {
    en: 'Sign in to upgrade or access Pro.',
    es: 'Inicia sesión para mejorar tu plan o acceder a Pro.',
    'pt-BR': 'Faça login para fazer upgrade ou acessar o Pro.',
    fr: 'Connectez-vous pour passer à Pro ou y accéder.'
  },
  planTokensPerMonth: {
    en: '{tokens} AI tokens / month',
    es: '{tokens} tokens de IA al mes',
    'pt-BR': '{tokens} tokens de IA por mês',
    fr: '{tokens} jetons IA par mois'
  },
  planStorage: {
    en: '{gb} GB asset storage',
    es: '{gb} GB de almacenamiento de recursos',
    'pt-BR': '{gb} GB de armazenamento de recursos',
    fr: "{gb} Go de stockage d'actifs"
  },
  // Tier names (Pro/Max) stay untranslated, so {tier} interpolates verbatim.
  goTier: {
    en: 'Go {tier}',
    es: 'Hazte {tier}',
    'pt-BR': 'Assine o {tier}',
    fr: 'Passer {tier}'
  },
  checkoutTitleUpgrade: {
    en: 'Complete your upgrade',
    es: 'Completa tu mejora',
    'pt-BR': 'Conclua seu upgrade',
    fr: 'Finalisez votre mise à niveau'
  },
  activeSubscriptionTitle: {
    en: 'Active Subscription',
    es: 'Suscripción activa',
    'pt-BR': 'Assinatura ativa',
    fr: 'Abonnement actif'
  },
  hasActiveSubscriptionHeading: {
    en: 'You Already Have an Active Subscription',
    es: 'Ya tienes una suscripción activa',
    'pt-BR': 'Você já tem uma assinatura ativa',
    fr: 'Vous avez déjà un abonnement actif'
  },
  subscriptionCountSingle: {
    en: 'You currently have 1 active subscription.',
    es: 'Actualmente tienes 1 suscripción activa.',
    'pt-BR': 'Atualmente você tem 1 assinatura ativa.',
    fr: 'Vous avez actuellement 1 abonnement actif.'
  },
  subscriptionCountMultiple: {
    en: 'You currently have {count} active subscriptions.',
    es: 'Actualmente tienes {count} suscripciones activas.',
    'pt-BR': 'Atualmente você tem {count} assinaturas ativas.',
    fr: 'Vous avez actuellement {count} abonnements actifs.'
  },
  multipleSubscriptionsNote: {
    en: 'Note: You have multiple subscriptions. Please manage them through the billing portal.',
    es: 'Nota: tienes varias suscripciones. Adminístralas desde el portal de facturación.',
    'pt-BR':
      'Observação: você tem várias assinaturas. Gerencie-as no portal de cobrança.',
    fr: 'Remarque : vous avez plusieurs abonnements. Gérez-les depuis le portail de facturation.'
  },
  billingPortalHint: {
    en: 'To add more tokens, manage your subscription, or upgrade/downgrade, please visit the billing portal.',
    es: 'Para añadir más tokens, administrar tu suscripción o cambiar de plan, visita el portal de facturación.',
    'pt-BR':
      'Para adicionar mais tokens, gerenciar sua assinatura ou mudar de plano, acesse o portal de cobrança.',
    fr: 'Pour ajouter des jetons, gérer votre abonnement ou changer de forfait, rendez-vous sur le portail de facturation.'
  },
  manageSubscription: {
    en: 'Manage Subscription',
    es: 'Administrar suscripción',
    'pt-BR': 'Gerenciar assinatura',
    fr: "Gérer l'abonnement"
  },
  welcomeToPro: {
    en: 'Welcome to Pro!',
    es: '¡Te damos la bienvenida a Pro!',
    'pt-BR': 'Boas-vindas ao Pro!',
    fr: 'Bienvenue dans Pro !'
  },
  proUnlocked: {
    en: 'Pro features are unlocked on your account.',
    es: 'Las funciones Pro están desbloqueadas en tu cuenta.',
    'pt-BR': 'Os recursos Pro estão desbloqueados na sua conta.',
    fr: 'Les fonctionnalités Pro sont débloquées sur votre compte.'
  },
  welcomeToMax: {
    en: 'Welcome to Max!',
    es: '¡Te damos la bienvenida a Max!',
    'pt-BR': 'Boas-vindas ao Max!',
    fr: 'Bienvenue dans Max !'
  },
  maxUnlocked: {
    en: 'Max features are unlocked on your account.',
    es: 'Las funciones Max están desbloqueadas en tu cuenta.',
    'pt-BR': 'Os recursos Max estão desbloqueados na sua conta.',
    fr: 'Les fonctionnalités Max sont débloquées sur votre compte.'
  },
  continueCta: {
    en: 'Continue',
    es: 'Continuar',
    'pt-BR': 'Continuar',
    fr: 'Continuer'
  },

  // EmbeddedCheckout status views
  processingPayment: {
    en: 'Processing your payment...',
    es: 'Procesando tu pago...',
    'pt-BR': 'Processando seu pagamento...',
    fr: 'Traitement de votre paiement...'
  },
  processingPaymentHint: {
    en: 'This usually takes just a few seconds',
    es: 'Esto suele tardar solo unos segundos',
    'pt-BR': 'Isso costuma levar só alguns segundos',
    fr: 'Cela ne prend généralement que quelques secondes'
  },
  almostThere: {
    en: 'Almost there!',
    es: '¡Ya casi está!',
    'pt-BR': 'Quase lá!',
    fr: 'Presque terminé !'
  },
  paymentFinalizing: {
    en: "Your payment went through and we're finalizing your account. A confirmation email is on the way. Refresh in a minute to see your updated balance.",
    es: 'Tu pago se realizó y estamos finalizando tu cuenta. Un correo de confirmación está en camino. Actualiza la página en un minuto para ver tu saldo actualizado.',
    'pt-BR':
      'Seu pagamento foi concluído e estamos finalizando sua conta. Um e-mail de confirmação está a caminho. Atualize a página em um minuto para ver seu saldo atualizado.',
    fr: 'Votre paiement a été effectué et nous finalisons votre compte. Un e-mail de confirmation est en route. Actualisez la page dans une minute pour voir votre solde à jour.'
  },
  paymentIssue: {
    en: 'Payment Issue',
    es: 'Problema con el pago',
    'pt-BR': 'Problema no pagamento',
    fr: 'Problème de paiement'
  },
  paymentErrorFallback: {
    en: 'Something went wrong with your payment. Please try again or contact support.',
    es: 'Algo salió mal con tu pago. Inténtalo de nuevo o contacta con soporte.',
    'pt-BR':
      'Algo deu errado com seu pagamento. Tente novamente ou entre em contato com o suporte.',
    fr: "Un problème est survenu avec votre paiement. Réessayez ou contactez l'assistance."
  },
  paymentSuccessTitle: {
    en: 'Payment Successful!',
    es: '¡Pago realizado!',
    'pt-BR': 'Pagamento concluído!',
    fr: 'Paiement réussi !'
  },
  paymentSuccessMessage: {
    en: 'Thanks for your purchase. Your account is ready to go.',
    es: 'Gracias por tu compra. Tu cuenta está lista.',
    'pt-BR': 'Obrigado pela sua compra. Sua conta está pronta.',
    fr: 'Merci pour votre achat. Votre compte est prêt.'
  },

  // Generator upgrade-success copy (mount-purchase-modal)
  genTokensReady: {
    en: 'Your tokens are ready — happy generating.',
    es: 'Tus tokens están listos: ¡a generar!',
    'pt-BR': 'Seus tokens estão prontos — boas gerações!',
    fr: 'Vos jetons sont prêts — bonnes générations !'
  },
  startGenerating: {
    en: 'Start Generating',
    es: 'Empezar a generar',
    'pt-BR': 'Começar a gerar',
    fr: 'Commencer à générer'
  },

  // Paywall surface registry (paywallSurfaces.jsx) — card/headline copy per
  // postCheckout surface. Format names (GLB glTF, file extensions) stay as-is.
  exportRequiresPro: {
    en: 'Export requires Pro',
    es: 'La exportación requiere Pro',
    'pt-BR': 'A exportação requer o Pro',
    fr: "L'export nécessite Pro"
  },
  surfaceExportTitle: {
    en: 'GLB glTF',
    es: 'GLB glTF',
    'pt-BR': 'GLB glTF',
    fr: 'GLB glTF'
  },
  surfaceExportSubtitle: {
    en: '.glb · 3D model export',
    es: '.glb · exportación de modelo 3D',
    'pt-BR': '.glb · exportação de modelo 3D',
    fr: '.glb · export de modèle 3D'
  },
  surfaceExportDesc: {
    en: 'GLB glTF export lets you use your 3D scene in any compatible tool, game engine, or AR platform.',
    es: 'La exportación GLB glTF te permite usar tu escena 3D en cualquier herramienta, motor de juegos o plataforma de RA compatible.',
    'pt-BR':
      'A exportação GLB glTF permite usar sua cena 3D em qualquer ferramenta, motor de jogos ou plataforma de RA compatível.',
    fr: "L'export GLB glTF vous permet d'utiliser votre scène 3D dans n'importe quel outil, moteur de jeu ou plateforme de RA compatible."
  },
  surfaceDxfTitle: {
    en: 'DXF Plan View',
    es: 'Plano DXF',
    'pt-BR': 'Planta DXF',
    fr: 'Plan DXF'
  },
  surfaceDxfSubtitle: {
    en: '.dxf · 2D CAD export',
    es: '.dxf · exportación CAD 2D',
    'pt-BR': '.dxf · exportação CAD 2D',
    fr: '.dxf · export CAO 2D'
  },
  surfaceDxfDesc: {
    en: 'DXF plan view export brings your street design into AutoCAD and other CAD tools as clean, layered 2D linework.',
    es: 'La exportación de plano DXF lleva tu diseño de calle a AutoCAD y otras herramientas CAD como líneas 2D limpias y organizadas por capas.',
    'pt-BR':
      'A exportação de planta DXF leva seu projeto de rua para o AutoCAD e outras ferramentas CAD como linhas 2D limpas e organizadas em camadas.',
    fr: "L'export de plan DXF transpose votre design de rue dans AutoCAD et d'autres outils CAO sous forme de tracés 2D propres et organisés en calques."
  },
  surfacePdfTitle: {
    en: 'PDF Plan View',
    es: 'Plano PDF',
    'pt-BR': 'Planta PDF',
    fr: 'Plan PDF'
  },
  surfacePdfSubtitle: {
    en: '.pdf · 2D plan export',
    es: '.pdf · exportación de plano 2D',
    'pt-BR': '.pdf · exportação de planta 2D',
    fr: '.pdf · export de plan 2D'
  },
  surfacePdfDesc: {
    en: 'PDF plan view export turns your street design into a print-ready vector plan you can publish and share anywhere.',
    es: 'La exportación de plano PDF convierte tu diseño de calle en un plano vectorial listo para imprimir que puedes publicar y compartir donde quieras.',
    'pt-BR':
      'A exportação de planta PDF transforma seu projeto de rua em uma planta vetorial pronta para impressão que você pode publicar e compartilhar em qualquer lugar.',
    fr: "L'export de plan PDF transforme votre design de rue en un plan vectoriel prêt à imprimer que vous pouvez publier et partager partout."
  },
  surfaceImageTitle: {
    en: 'AI Render',
    es: 'Render con IA',
    'pt-BR': 'Render com IA',
    fr: 'Rendu IA'
  },
  surfaceImageSubtitle: {
    en: 'Generation tokens · AI image rendering',
    es: 'Tokens de generación · renderizado de imágenes con IA',
    'pt-BR': 'Tokens de geração · renderização de imagens com IA',
    fr: "Jetons de génération · rendu d'images par IA"
  },
  surfaceImageHeadline: {
    en: 'More AI generation tokens',
    es: 'Más tokens de generación IA',
    'pt-BR': 'Mais tokens de geração de IA',
    fr: 'Plus de jetons de génération IA'
  },
  surfaceImageDesc: {
    en: 'AI renders use generation tokens. A paid plan refreshes your token balance every month so you can keep generating across every available AI model.',
    es: 'Los renders con IA usan tokens de generación. Un plan de pago renueva tu saldo de tokens cada mes para que sigas generando con todos los modelos de IA disponibles.',
    'pt-BR':
      'Renders com IA usam tokens de geração. Um plano pago renova seu saldo de tokens todo mês para você continuar gerando com todos os modelos de IA disponíveis.',
    fr: "Les rendus IA utilisent des jetons de génération. Un forfait payant renouvelle votre solde de jetons chaque mois pour continuer à générer avec tous les modèles d'IA disponibles."
  },
  surfacePrivateSceneTitle: {
    en: 'Private scene',
    es: 'Escena privada',
    'pt-BR': 'Cena privada',
    fr: 'Scène privée'
  },
  surfacePrivateSceneSubtitle: {
    en: 'Only you can open it',
    es: 'Solo tú puedes abrirla',
    'pt-BR': 'Só você pode abri-la',
    fr: "Vous seul pouvez l'ouvrir"
  },
  surfacePrivateSceneHeadline: {
    en: 'Keep your scenes private',
    es: 'Mantén tus escenas privadas',
    'pt-BR': 'Mantenha suas cenas privadas',
    fr: 'Gardez vos scènes privées'
  },
  surfacePrivateSceneDesc: {
    en: 'Work on projects before they are public. A private scene opens only for you, is never listed in the community scenes and cannot be embedded. An unlisted scene opens for anyone with its link, without being listed.',
    es: 'Trabaja en tus proyectos antes de hacerlos públicos. Una escena privada solo se abre para ti, nunca aparece en las escenas de la comunidad y no se puede insertar. Una escena no listada se abre para quien tenga el enlace, sin aparecer en la lista.',
    'pt-BR':
      'Trabalhe em seus projetos antes de torná-los públicos. Uma cena privada abre só para você, nunca aparece nas cenas da comunidade e não pode ser incorporada. Uma cena não listada abre para quem tiver o link, sem aparecer na lista.',
    fr: "Travaillez sur vos projets avant de les rendre publics. Une scène privée ne s'ouvre que pour vous, n'apparaît jamais dans les scènes de la communauté et ne peut pas être intégrée. Une scène non listée s'ouvre pour quiconque a son lien, sans être listée."
  },
  surfaceGeoTitle: {
    en: 'Geospatial',
    es: 'Geoespacial',
    'pt-BR': 'Geoespacial',
    fr: 'Géospatial'
  },
  surfaceGeoSubtitle: {
    en: 'Real-world location · 3D map context',
    es: 'Ubicación real · contexto de mapa 3D',
    'pt-BR': 'Localização real · contexto de mapa 3D',
    fr: 'Lieu réel · contexte de carte 3D'
  },
  surfaceGeoHeadline: {
    en: 'Unlimited geospatial lookups',
    es: 'Búsquedas geoespaciales ilimitadas',
    'pt-BR': 'Consultas geoespaciais ilimitadas',
    fr: 'Recherches géospatiales illimitées'
  },
  surfaceGeoDesc: {
    en: 'Place your scene on a real-world map with 3D context of the surrounding environment. Pro unlocks unlimited location changes.',
    es: 'Sitúa tu escena en un mapa del mundo real con contexto 3D del entorno. Pro desbloquea cambios de ubicación ilimitados.',
    'pt-BR':
      'Posicione sua cena em um mapa do mundo real com contexto 3D do entorno. O Pro desbloqueia mudanças de localização ilimitadas.',
    fr: "Placez votre scène sur une carte du monde réel avec le contexte 3D de l'environnement. Pro débloque les changements de lieu illimités."
  },
  surfaceAssistantTitle: {
    en: 'AI Assistant',
    es: 'Asistente de IA',
    'pt-BR': 'Assistente de IA',
    fr: 'Assistant IA'
  },
  surfaceAssistantSubtitle: {
    en: 'Build and edit scenes by asking',
    es: 'Crea y edita escenas con solo pedirlo',
    'pt-BR': 'Crie e edite cenas apenas pedindo',
    fr: 'Créez et modifiez des scènes sur simple demande'
  },
  surfaceAssistantHeadline: {
    en: 'Keep building with the assistant',
    es: 'Sigue creando con el asistente',
    'pt-BR': 'Continue criando com o assistente',
    fr: "Continuez à créer avec l'assistant"
  },
  surfaceAssistantDesc: {
    en: 'Free includes 50 assistant steps a day. Pro includes 125 and Max 500, so you can carry on right away.',
    es: 'El plan gratuito incluye 50 pasos del asistente al día. Pro incluye 125 y Max 500, para que puedas continuar de inmediato.',
    'pt-BR':
      'O plano gratuito inclui 50 passos do assistente por dia. O Pro inclui 125 e o Max 500, para você continuar agora mesmo.',
    fr: "L'offre gratuite comprend 50 étapes de l'assistant par jour. Pro en comprend 125 et Max 500, pour continuer tout de suite."
  },
  surfaceStorageTitle: {
    en: 'Cloud Storage',
    es: 'Almacenamiento en la nube',
    'pt-BR': 'Armazenamento na nuvem',
    fr: 'Stockage cloud'
  },
  surfaceStorageSubtitle: {
    en: 'Custom models & textures',
    es: 'Modelos y texturas personalizados',
    'pt-BR': 'Modelos e texturas personalizados',
    fr: 'Modèles et textures personnalisés'
  },
  surfaceStorageHeadline: {
    en: '50× more space for custom models',
    es: '50× más espacio para modelos personalizados',
    'pt-BR': '50× mais espaço para modelos personalizados',
    fr: "50× plus d'espace pour vos modèles personnalisés"
  },
  surfaceStorageDesc: {
    en: 'Your work is safe. The Free plan includes 100 MB of asset storage; Pro gives you 5 GB to grow into for custom models, textures, and splats.',
    es: 'Tu trabajo está a salvo. El plan Free incluye 100 MB de almacenamiento de recursos; Pro te da 5 GB para crecer con modelos personalizados, texturas y splats.',
    'pt-BR':
      'Seu trabalho está seguro. O plano Free inclui 100 MB de armazenamento de recursos; o Pro oferece 5 GB para crescer com modelos personalizados, texturas e splats.',
    fr: "Votre travail est en sécurité. Le forfait Free inclut 100 Mo de stockage d'actifs ; Pro vous donne 5 Go pour vos modèles personnalisés, textures et splats."
  },
  surfaceWatermarkTitle: {
    en: 'Snapshot',
    es: 'Instantánea',
    'pt-BR': 'Instantâneo',
    fr: 'Instantané'
  },
  surfaceWatermarkSubtitle: {
    en: '.jpg / .png · 2D image export',
    es: '.jpg / .png · exportación de imagen 2D',
    'pt-BR': '.jpg / .png · exportação de imagem 2D',
    fr: ".jpg / .png · export d'image 2D"
  },
  surfaceWatermarkHeadline: {
    en: 'Remove the watermark',
    es: 'Quita la marca de agua',
    'pt-BR': "Remova a marca d'água",
    fr: 'Supprimez le filigrane'
  },
  surfaceWatermarkDesc: {
    en: 'Share polished snapshots in client presentations, planning reports, and social posts.',
    es: 'Comparte instantáneas impecables en presentaciones para clientes, informes de planificación y redes sociales.',
    'pt-BR':
      'Compartilhe instantâneos impecáveis em apresentações para clientes, relatórios de planejamento e redes sociais.',
    fr: 'Partagez des instantanés soignés dans vos présentations client, rapports de planification et publications sociales.'
  },
  watermarkSecondaryCta: {
    en: 'Download now with watermark',
    es: 'Descargar ahora con marca de agua',
    'pt-BR': "Baixar agora com marca d'água",
    fr: 'Télécharger maintenant avec filigrane'
  },

  // Assets panel filter tabs
  filterAll: { en: 'All', es: 'Todos', 'pt-BR': 'Todos', fr: 'Tous' },
  filterMeshes: {
    en: 'Meshes',
    es: 'Mallas',
    'pt-BR': 'Malhas',
    fr: 'Maillages'
  },
  // "Splat" is a technical term (Gaussian splats) kept untranslated, matching
  // the editor catalogs.
  filterSplats: { en: 'Splats', es: 'Splats', 'pt-BR': 'Splats', fr: 'Splats' },
  filterImages: {
    en: 'Images',
    es: 'Imágenes',
    'pt-BR': 'Imagens',
    fr: 'Images'
  },
  filterVideo: { en: 'Video', es: 'Video', 'pt-BR': 'Vídeo', fr: 'Vidéo' },

  // Assets empty/loading states
  noAssetsYet: {
    en: 'No assets yet',
    es: 'Aún no hay recursos',
    'pt-BR': 'Ainda não há recursos',
    fr: 'Aucun actif pour le moment'
  },
  noAssetsYetUploadHint: {
    en: 'No assets yet. Drag GLB or image files in, or click Upload.',
    es: 'Aún no hay recursos. Arrastra archivos GLB o de imagen, o haz clic en Subir.',
    'pt-BR':
      'Ainda não há recursos. Arraste arquivos GLB ou de imagem, ou clique em Enviar.',
    fr: 'Aucun actif pour le moment. Glissez des fichiers GLB ou image, ou cliquez sur Téléverser.'
  },
  noMeshAssetsYet: {
    en: 'No mesh assets yet.',
    es: 'Aún no hay recursos de malla.',
    'pt-BR': 'Ainda não há recursos de malha.',
    fr: 'Aucun maillage pour le moment.'
  },
  noSplatAssetsYet: {
    en: 'No splat assets yet.',
    es: 'Aún no hay recursos de splat.',
    'pt-BR': 'Ainda não há recursos de splat.',
    fr: 'Aucun splat pour le moment.'
  },
  noImageAssetsYet: {
    en: 'No image assets yet.',
    es: 'Aún no hay recursos de imagen.',
    'pt-BR': 'Ainda não há recursos de imagem.',
    fr: 'Aucune image pour le moment.'
  },
  noVideoAssetsYet: {
    en: 'No video assets yet.',
    es: 'Aún no hay recursos de video.',
    'pt-BR': 'Ainda não há recursos de vídeo.',
    fr: 'Aucune vidéo pour le moment.'
  },
  loadingGallery: {
    en: 'Loading gallery...',
    es: 'Cargando galería...',
    'pt-BR': 'Carregando galeria...',
    fr: 'Chargement de la galerie...'
  },

  // Asset picker / replace asset (#2142)
  replace: {
    en: 'Replace',
    es: 'Reemplazar',
    'pt-BR': 'Substituir',
    fr: 'Remplacer'
  },
  replaceAssetTitleMesh: {
    en: 'Choose a replacement 3D model',
    es: 'Elige un modelo 3D de reemplazo',
    'pt-BR': 'Escolha um modelo 3D substituto',
    fr: 'Choisissez un modèle 3D de remplacement'
  },
  replaceAssetTitleSplat: {
    en: 'Choose a replacement splat',
    es: 'Elige un splat de reemplazo',
    'pt-BR': 'Escolha um splat substituto',
    fr: 'Choisissez un splat de remplacement'
  },
  replaceAssetTitleImage: {
    en: 'Choose a replacement image',
    es: 'Elige una imagen de reemplazo',
    'pt-BR': 'Escolha uma imagem substituta',
    fr: 'Choisissez une image de remplacement'
  },
  // Generic confirm for pickers that fill a slot rather than replace.
  choose: {
    en: 'Choose',
    es: 'Elegir',
    'pt-BR': 'Escolher',
    fr: 'Choisir'
  },
  assetPickerSelectHint: {
    en: 'Select an asset',
    es: 'Selecciona un recurso',
    'pt-BR': 'Selecione um recurso',
    fr: 'Sélectionnez un actif'
  },
  assetPickerLoadFailed: {
    en: "Couldn't load your assets. Please try again.",
    es: 'No se pudieron cargar tus recursos. Inténtalo de nuevo.',
    'pt-BR': 'Não foi possível carregar seus recursos. Tente novamente.',
    fr: 'Impossible de charger vos actifs. Veuillez réessayer.'
  },
  assetSortLabel: {
    en: 'Sort by',
    es: 'Ordenar por',
    'pt-BR': 'Ordenar por',
    fr: 'Trier par'
  },
  assetSortNewest: {
    en: 'Newest first',
    es: 'Más recientes primero',
    'pt-BR': 'Mais recentes primeiro',
    fr: "Les plus récents d'abord"
  },
  assetSortOldest: {
    en: 'Oldest first',
    es: 'Más antiguos primero',
    'pt-BR': 'Mais antigos primeiro',
    fr: "Les plus anciens d'abord"
  },
  assetSortNameAsc: {
    en: 'Name A-Z',
    es: 'Nombre A-Z',
    'pt-BR': 'Nome A-Z',
    fr: 'Nom A-Z'
  },
  assetSortNameDesc: {
    en: 'Name Z-A',
    es: 'Nombre Z-A',
    'pt-BR': 'Nome Z-A',
    fr: 'Nom Z-A'
  },
  assetReplaced: {
    en: 'Asset replaced',
    es: 'Recurso reemplazado',
    'pt-BR': 'Recurso substituído',
    fr: 'Actif remplacé'
  },

  // Assets panel chrome
  signInToViewAssets: {
    en: 'Sign in to view your assets.',
    es: 'Inicia sesión para ver tus recursos.',
    'pt-BR': 'Faça login para ver seus recursos.',
    fr: 'Connectez-vous pour voir vos actifs.'
  },
  upload: {
    en: 'Upload',
    es: 'Subir',
    'pt-BR': 'Enviar',
    fr: 'Téléverser'
  },
  uploading: {
    en: 'Uploading…',
    es: 'Subiendo…',
    'pt-BR': 'Enviando…',
    fr: 'Téléversement…'
  },
  // In-flight upload stages, shared by every surface that shows one (see
  // shared/assets/uploadStageLabels.js). "Preparing" covers the quota
  // preflight: nothing is moving yet, so it must not say Uploading.
  uploadStagePreparing: {
    en: 'Preparing…',
    es: 'Preparando…',
    'pt-BR': 'Preparando…',
    fr: 'Préparation…'
  },
  uploadStageOptimizing: {
    en: 'Optimizing…',
    es: 'Optimizando…',
    'pt-BR': 'Otimizando…',
    fr: 'Optimisation…'
  },
  uploadStageUploading: {
    en: 'Uploading…',
    es: 'Subiendo…',
    'pt-BR': 'Enviando…',
    fr: 'Téléversement…'
  },
  uploadStageUploadingPct: {
    en: 'Uploading {pct}%',
    es: 'Subiendo {pct}%',
    'pt-BR': 'Enviando {pct}%',
    fr: 'Téléversement {pct}%'
  },
  uploadStageFinishing: {
    en: 'Finishing…',
    es: 'Finalizando…',
    'pt-BR': 'Finalizando…',
    fr: 'Finalisation…'
  },
  uploadAnAsset: {
    en: 'Upload an asset',
    es: 'Subir un recurso',
    'pt-BR': 'Enviar um recurso',
    fr: 'Téléverser un actif'
  },
  uploadTileHint: {
    en: 'Model, splat, image or video',
    es: 'Modelo, splat, imagen o video',
    'pt-BR': 'Modelo, splat, imagem ou vídeo',
    fr: 'Modèle, splat, image ou vidéo'
  },
  uploadTileHintScene: {
    en: 'or drop a file on the scene',
    es: 'o suelta un archivo en la escena',
    'pt-BR': 'ou solte um arquivo na cena',
    fr: 'ou déposez un fichier sur la scène'
  },
  // Editor Assets panel library picker: the shared 3DStreet Library (the
  // brand name is never translated) or the user's / team's own library.
  assetSourceSwitch: {
    en: 'Asset source',
    es: 'Origen de los recursos',
    'pt-BR': 'Origem dos recursos',
    fr: 'Source des actifs'
  },
  assetSourceCatalog: {
    en: '3DStreet Library',
    es: 'Biblioteca de 3DStreet',
    'pt-BR': 'Biblioteca do 3DStreet',
    fr: 'Bibliothèque 3DStreet'
  },
  catalogBackToFolders: {
    en: 'Back to all folders',
    es: 'Volver a todas las carpetas',
    'pt-BR': 'Voltar para todas as pastas',
    fr: 'Retour à tous les dossiers'
  },
  catalogBreadcrumb: {
    en: 'Folder path',
    es: 'Ruta de la carpeta',
    'pt-BR': 'Caminho da pasta',
    fr: 'Chemin du dossier'
  },
  assetSourceCatalogHint: {
    en: 'Click to place, or drag onto the scene',
    es: 'Haz clic para colocar o arrastra a la escena',
    'pt-BR': 'Clique para posicionar ou arraste para a cena',
    fr: 'Cliquez pour placer ou faites glisser sur la scène'
  },
  // What a card does in the user's / a team's library (the 3DStreet
  // Library's cards place on click instead: assetSourceCatalogHint).
  assetLibraryHint: {
    en: 'Click to open · drag onto the scene to place',
    es: 'Haz clic para abrir · arrastra a la escena para colocar',
    'pt-BR': 'Clique para abrir · arraste para a cena para posicionar',
    fr: 'Cliquez pour ouvrir · faites glisser sur la scène pour placer'
  },
  assetSourceUploadOwn: {
    en: 'Upload your own',
    es: 'Sube el tuyo',
    'pt-BR': 'Envie o seu',
    fr: 'Importer le vôtre'
  },
  uploadInProgress: {
    en: 'An upload is already in progress',
    es: 'Ya hay una subida en curso',
    'pt-BR': 'Já há um envio em andamento',
    fr: 'Un téléversement est déjà en cours'
  },
  refreshAssets: {
    en: 'Refresh assets',
    es: 'Actualizar recursos',
    'pt-BR': 'Atualizar recursos',
    fr: 'Actualiser les actifs'
  },
  itemSingular: { en: 'item', es: 'elemento', 'pt-BR': 'item', fr: 'élément' },
  itemPlural: {
    en: 'items',
    es: 'elementos',
    'pt-BR': 'itens',
    fr: 'éléments'
  },

  // Bollard Buddy — AR island strings (ProfileButton sign-in prompt + gallery
  // toasts). "Bollard Buddy" is the product name and is never translated.
  bbSignInMessage: {
    en: 'Save your scenes and access your gallery with your 3DStreet account.',
    es: 'Guarda tus escenas y accede a tu galería con tu cuenta de 3DStreet.',
    'pt-BR': 'Salve suas cenas e acesse sua galeria com sua conta 3DStreet.',
    fr: 'Enregistrez vos scènes et accédez à votre galerie avec votre compte 3DStreet.'
  },
  bbPhotoSaved: {
    en: 'Photo saved to gallery!',
    es: '¡Foto guardada en la galería!',
    'pt-BR': 'Foto salva na galeria!',
    fr: 'Photo enregistrée dans la galerie !'
  },
  bbPhotoSaveFailed: {
    en: 'Failed to save photo',
    es: 'No se pudo guardar la foto',
    'pt-BR': 'Falha ao salvar a foto',
    fr: "Échec de l'enregistrement de la photo"
  },
  bbGeneratorSendFailed: {
    en: 'Failed to send photo to the AI generator',
    es: 'No se pudo enviar la foto al generador de IA',
    'pt-BR': 'Falha ao enviar a foto para o gerador de IA',
    fr: "Échec de l'envoi de la photo au générateur IA"
  },

  // Bollard Buddy — static AR page UI (object picker, CTAs). Object names label
  // the placeable street furniture; "SafeHit" is a brand name kept as-is.
  bbObjectBollard: {
    en: 'Bollard',
    es: 'Bolardo',
    'pt-BR': 'Balizador',
    fr: 'Borne'
  },
  bbObjectCone: { en: 'Cone', es: 'Cono', 'pt-BR': 'Cone', fr: 'Cône' },
  bbSelectObject: {
    en: 'Select Object',
    es: 'Seleccionar objeto',
    'pt-BR': 'Selecionar objeto',
    fr: 'Sélectionner un objet'
  },
  bbTapToPlace: {
    en: 'Tap on ground to place',
    es: 'Toca el suelo para colocar',
    'pt-BR': 'Toque no chão para posicionar',
    fr: 'Touchez le sol pour placer'
  },
  bbWebxrBeta: {
    en: 'WebXR Beta',
    es: 'WebXR Beta',
    'pt-BR': 'WebXR Beta',
    fr: 'WebXR Beta'
  },
  bbIosBest: {
    en: 'Best on iOS:',
    es: 'Mejor en iOS:',
    'pt-BR': 'Melhor no iOS:',
    fr: 'Meilleur sur iOS :'
  },
  bbIosGetApp: {
    en: 'Get the app',
    es: 'Descarga la app',
    'pt-BR': 'Baixe o app',
    fr: "Télécharger l'app"
  },
  bbDismiss: {
    en: 'Dismiss',
    es: 'Descartar',
    'pt-BR': 'Dispensar',
    fr: 'Ignorer'
  },
  bbDesktopBestOniPhone: {
    en: 'Bollard Buddy is best on iPhone.',
    es: 'Bollard Buddy funciona mejor en iPhone.',
    'pt-BR': 'O Bollard Buddy funciona melhor no iPhone.',
    fr: 'Bollard Buddy est meilleur sur iPhone.'
  },
  bbGetIosApp: {
    en: 'get the iOS app',
    es: 'descarga la app de iOS',
    'pt-BR': 'baixe o app para iOS',
    fr: "télécharger l'app iOS"
  },
  bbScanQr: {
    en: 'or scan the QR code above to use the web version.',
    es: 'o escanea el código QR de arriba para usar la versión web.',
    'pt-BR': 'ou escaneie o QR code acima para usar a versão web.',
    fr: 'ou scannez le code QR ci-dessus pour utiliser la version web.'
  },

  // .gltf upload rejection (shared/asset-upload/analyzeGltf.js, #1951)
  gltfExternalRefs: {
    en: "{filename} references separate files that can't be uploaded together. Export a single .glb file instead, convert at https://gltf.report.",
    es: '{filename} hace referencia a archivos separados que no se pueden subir juntos. Exporta un solo archivo .glb en su lugar, o conviértelo en https://gltf.report.',
    'pt-BR':
      '{filename} faz referência a arquivos separados que não podem ser enviados juntos. Em vez disso, exporte um único arquivo .glb ou converta em https://gltf.report.',
    fr: '{filename} fait référence à des fichiers séparés qui ne peuvent pas être téléversés ensemble. Exportez plutôt un seul fichier .glb, ou convertissez-le sur https://gltf.report.'
  },
  gltfInvalid: {
    en: '{filename} is not a valid glTF file. Export a single .glb file and try again.',
    es: '{filename} no es un archivo glTF válido. Exporta un solo archivo .glb e inténtalo de nuevo.',
    'pt-BR':
      '{filename} não é um arquivo glTF válido. Exporte um único arquivo .glb e tente novamente.',
    fr: "{filename} n'est pas un fichier glTF valide. Exportez un seul fichier .glb et réessayez."
  },

  // Re-running the optimization pipeline on an existing asset, from the Size
  // row of the mesh details modal (shared/asset-upload/reoptimizeAsset.js).
  // Three labels for the same action, matching what that row already says:
  // optimization was skipped / there is a variant to improve on / the upload
  // predates the pipeline entirely.
  reoptimizeRetry: {
    en: 'Retry optimization',
    es: 'Reintentar optimización',
    'pt-BR': 'Tentar otimizar de novo',
    fr: "Réessayer l'optimisation"
  },
  reoptimizeAgain: {
    en: 'Reoptimize',
    es: 'Reoptimizar',
    'pt-BR': 'Reotimizar',
    fr: 'Réoptimiser'
  },
  reoptimizeStart: {
    en: 'Optimize',
    es: 'Optimizar',
    'pt-BR': 'Otimizar',
    fr: 'Optimiser'
  },
  // In-place progress on the button itself. The first stage fetches the
  // original glb, but that is an implementation detail: "Preparing" tells
  // the user what the step is for, not how it works.
  reoptimizePreparing: {
    en: 'Preparing…',
    es: 'Preparando…',
    'pt-BR': 'Preparando…',
    fr: 'Préparation…'
  },
  reoptimizeOptimizing: {
    en: 'Optimizing…',
    es: 'Optimizando…',
    'pt-BR': 'Otimizando…',
    fr: 'Optimisation…'
  },
  reoptimizeUploading: {
    en: 'Uploading…',
    es: 'Subiendo…',
    'pt-BR': 'Enviando…',
    fr: 'Téléversement…'
  },
  // Outcomes. A no-win run is reported as a message, not an error: the asset
  // is left exactly as it was.
  reoptimizeDone: {
    en: 'Reoptimized — {size} (saved {saved}).',
    es: 'Reoptimizado — {size} (ahorro de {saved}).',
    'pt-BR': 'Reotimizado — {size} (economia de {saved}).',
    fr: 'Réoptimisé — {size} ({saved} économisés).'
  },
  reoptimizeAlreadyOptimal: {
    en: 'Already optimal — the current pipeline produced nothing smaller.',
    es: 'Ya es óptimo: el proceso actual no produjo nada más pequeño.',
    'pt-BR': 'Já está ótimo — o processo atual não gerou nada menor.',
    fr: "Déjà optimal — le traitement actuel n'a rien produit de plus petit."
  },
  reoptimizeAlreadyOptimized: {
    en: 'Already optimized — this model has nothing left for the pipeline to do.',
    es: 'Ya está optimizado: el proceso no tiene nada más que hacer con este modelo.',
    'pt-BR':
      'Já otimizado — o processo não tem mais nada a fazer neste modelo.',
    fr: "Déjà optimisé — le traitement n'a plus rien à faire sur ce modèle."
  },
  reoptimizeNoChange: {
    en: 'No change.',
    es: 'Sin cambios.',
    'pt-BR': 'Sem alterações.',
    fr: 'Aucun changement.'
  },
  // The pipeline gave up rather than judged the model; the asset is unchanged.
  reoptimizeTimedOut: {
    en: 'Optimization timed out. The model is unchanged — try again on a faster device.',
    es: 'La optimización agotó el tiempo. El modelo no cambió; inténtalo en un dispositivo más rápido.',
    'pt-BR':
      'A otimização excedeu o tempo. O modelo não mudou — tente em um dispositivo mais rápido.',
    fr: "L'optimisation a expiré. Le modèle est inchangé — réessayez sur un appareil plus rapide."
  },
  reoptimizeWorkerError: {
    en: 'Optimization failed on this model. It is unchanged.',
    es: 'La optimización falló con este modelo. No cambió.',
    'pt-BR': 'A otimização falhou neste modelo. Ele não mudou.',
    fr: "L'optimisation a échoué sur ce modèle. Il est inchangé."
  },
  reoptimizeFailed: {
    en: 'Reoptimize failed',
    es: 'Error al reoptimizar',
    'pt-BR': 'Falha ao reotimizar',
    fr: 'Échec de la réoptimisation'
  },
  // Reversal of a lossy optimization: drops the optimized variant so the
  // original is served again. Sibling of the Reoptimize button.
  reoptimizeRemove: {
    en: 'Remove optimized',
    es: 'Quitar optimizado',
    'pt-BR': 'Remover otimizado',
    fr: "Retirer l'optimisé"
  },
  reoptimizeRemoved: {
    en: 'Optimized version removed. The original is served again.',
    es: 'Versión optimizada eliminada. Se vuelve a servir el original.',
    'pt-BR': 'Versão otimizada removida. O original volta a ser usado.',
    fr: "Version optimisée retirée. L'original est de nouveau servi."
  },
  reoptimizeRemoveFailed: {
    en: 'Could not remove the optimized version',
    es: 'No se pudo eliminar la versión optimizada',
    'pt-BR': 'Não foi possível remover a versão otimizada',
    fr: 'Impossible de retirer la version optimisée'
  },

  // "Copy to my library" on another user's asset in the mesh details modal
  // (shared/asset-upload/copyAsset.js): downloads the original and uploads
  // it as the viewer's own asset, so they can optimize and keep it.
  copyToLibrary: {
    en: 'Copy to my library',
    es: 'Copiar a mi biblioteca',
    'pt-BR': 'Copiar para minha biblioteca',
    fr: 'Copier dans ma bibliothèque'
  },
  copyToLibraryHint: {
    en: 'Makes your own copy: it uses your storage, gets optimized on upload, and stays even if the owner removes theirs.',
    es: 'Crea tu propia copia: usa tu almacenamiento, se optimiza al subir y se conserva aunque el propietario elimine la suya.',
    'pt-BR':
      'Cria sua própria cópia: usa seu armazenamento, é otimizada no envio e permanece mesmo se o dono remover a dele.',
    fr: "Crée votre propre copie : elle utilise votre stockage, est optimisée à l'envoi et reste même si le propriétaire supprime la sienne."
  },
  copyToLibraryCopying: {
    en: 'Copying to your library…',
    es: 'Copiando a tu biblioteca…',
    'pt-BR': 'Copiando para sua biblioteca…',
    fr: 'Copie dans votre bibliothèque…'
  },
  copyStagePreparing: {
    en: 'Preparing the original…',
    es: 'Preparando el original…',
    'pt-BR': 'Preparando o original…',
    fr: "Préparation de l'original…"
  },
  copyStageOptimizing: {
    en: 'Optimizing your copy…',
    es: 'Optimizando tu copia…',
    'pt-BR': 'Otimizando sua cópia…',
    fr: 'Optimisation de votre copie…'
  },
  copyStageUploading: {
    en: 'Uploading to your library…',
    es: 'Subiendo a tu biblioteca…',
    'pt-BR': 'Enviando para sua biblioteca…',
    fr: 'Envoi dans votre bibliothèque…'
  },
  copyStageFinishing: {
    en: 'Finishing up…',
    es: 'Finalizando…',
    'pt-BR': 'Finalizando…',
    fr: 'Finalisation…'
  },
  copyToLibraryDone: {
    en: 'Copied to your library.',
    es: 'Copiado a tu biblioteca.',
    'pt-BR': 'Copiado para sua biblioteca.',
    fr: 'Copié dans votre bibliothèque.'
  },
  // When the modal was opened from an entity: the scene now uses the copy.
  copyToLibraryDoneSwapped: {
    en: 'Copied to your library. This scene now uses your copy.',
    es: 'Copiado a tu biblioteca. Esta escena ahora usa tu copia.',
    'pt-BR': 'Copiado para sua biblioteca. Esta cena agora usa sua cópia.',
    fr: 'Copié dans votre bibliothèque. Cette scène utilise maintenant votre copie.'
  },
  copyToLibraryFailed: {
    en: 'Could not copy this asset',
    es: 'No se pudo copiar este recurso',
    'pt-BR': 'Não foi possível copiar este recurso',
    fr: 'Impossible de copier cette ressource'
  },

  // Mesh/splat details modal chrome (shared/assets/components/
  // MeshDetailsModal.jsx).
  meshPreviousItem: {
    en: 'Previous item',
    es: 'Elemento anterior',
    'pt-BR': 'Item anterior',
    fr: 'Élément précédent'
  },
  meshNextItem: {
    en: 'Next item',
    es: 'Elemento siguiente',
    'pt-BR': 'Próximo item',
    fr: 'Élément suivant'
  },
  meshTypeModel: {
    en: 'Model',
    es: 'Modelo',
    'pt-BR': 'Modelo',
    fr: 'Modèle'
  },
  // Kept untranslated: "splat" is the established term for the format.
  meshTypeSplat: {
    en: 'Splat',
    es: 'Splat',
    'pt-BR': 'Splat',
    fr: 'Splat'
  },
  meshUntitled: {
    en: 'Untitled',
    es: 'Sin título',
    'pt-BR': 'Sem título',
    fr: 'Sans titre'
  },
  meshViewerTitle: {
    en: '3D model',
    es: 'Modelo 3D',
    'pt-BR': 'Modelo 3D',
    fr: 'Modèle 3D'
  },
  meshNotAvailable: {
    en: 'Asset not available',
    es: 'Recurso no disponible',
    'pt-BR': 'Recurso não disponível',
    fr: 'Actif non disponible'
  },
  meshDeletedTitle: {
    en: 'Marked for deletion',
    es: 'Marcado para eliminación',
    'pt-BR': 'Marcado para exclusão',
    fr: 'Marqué pour suppression'
  },
  meshDeletedBody: {
    en: 'This model will be permanently purged on the next cleanup pass. Restore it to keep using it in your scenes.',
    es: 'Este modelo se eliminará definitivamente en la próxima limpieza. Restáuralo para seguir usándolo en tus escenas.',
    'pt-BR':
      'Este modelo será excluído permanentemente na próxima limpeza. Restaure-o para continuar usando nas suas cenas.',
    fr: "Ce modèle sera définitivement supprimé lors du prochain nettoyage. Restaurez-le pour continuer à l'utiliser dans vos scènes."
  },
  meshDisplayName: {
    en: 'Display name',
    es: 'Nombre visible',
    'pt-BR': 'Nome de exibição',
    fr: 'Nom affiché'
  },
  meshSaveChanges: {
    en: 'Save changes',
    es: 'Guardar cambios',
    'pt-BR': 'Salvar alterações',
    fr: 'Enregistrer les modifications'
  },
  meshSaving: {
    en: 'Saving…',
    es: 'Guardando…',
    'pt-BR': 'Salvando…',
    fr: 'Enregistrement…'
  },
  meshFieldFile: {
    en: 'File:',
    es: 'Archivo:',
    'pt-BR': 'Arquivo:',
    fr: 'Fichier :'
  },
  meshFieldSize: {
    en: 'Size:',
    es: 'Tamaño:',
    'pt-BR': 'Tamanho:',
    fr: 'Taille :'
  },
  meshFieldOptimization: {
    en: 'Optimization:',
    es: 'Optimización:',
    'pt-BR': 'Otimização:',
    fr: 'Optimisation :'
  },
  meshFieldFormat: {
    en: 'Format:',
    es: 'Formato:',
    'pt-BR': 'Formato:',
    fr: 'Format :'
  },
  meshFieldUploaded: {
    en: 'Uploaded:',
    es: 'Subido:',
    'pt-BR': 'Enviado:',
    fr: 'Téléversé :'
  },
  meshFieldAssetId: {
    en: 'Asset ID:',
    es: 'ID del recurso:',
    'pt-BR': 'ID do recurso:',
    fr: "ID de l'actif :"
  },
  meshFieldOwner: {
    en: 'Owner:',
    es: 'Propietario:',
    'pt-BR': 'Proprietário:',
    fr: 'Propriétaire :'
  },
  meshOwnerYou: {
    en: 'you',
    es: 'tú',
    'pt-BR': 'você',
    fr: 'vous'
  },
  meshOwnerOther: {
    en: 'another user',
    es: 'otro usuario',
    'pt-BR': 'outro usuário',
    fr: 'un autre utilisateur'
  },
  meshOptimizedReady: {
    en: 'Optimized variant ready',
    es: 'Variante optimizada lista',
    'pt-BR': 'Variante otimizada pronta',
    fr: 'Variante optimisée prête'
  },
  meshOptimizingJob: {
    en: 'Optimizing… ({status})',
    es: 'Optimizando… ({status})',
    'pt-BR': 'Otimizando… ({status})',
    fr: 'Optimisation… ({status})'
  },
  meshJobQueued: {
    en: 'queued',
    es: 'en cola',
    'pt-BR': 'na fila',
    fr: "en file d'attente"
  },
  meshJobRunning: {
    en: 'running',
    es: 'en curso',
    'pt-BR': 'em execução',
    fr: 'en cours'
  },
  meshJobSaving: {
    en: 'saving',
    es: 'guardando',
    'pt-BR': 'salvando',
    fr: 'enregistrement'
  },
  meshRestore: {
    en: 'Restore',
    es: 'Restaurar',
    'pt-BR': 'Restaurar',
    fr: 'Restaurer'
  },
  meshDelete: {
    en: 'Delete',
    es: 'Eliminar',
    'pt-BR': 'Excluir',
    fr: 'Supprimer'
  },
  meshDeleteConfirm: {
    en: 'Delete "{name}"?',
    es: '¿Eliminar "{name}"?',
    'pt-BR': 'Excluir "{name}"?',
    fr: 'Supprimer « {name} » ?'
  },
  meshSetThumbnail: {
    en: 'Set thumbnail from current view',
    es: 'Definir miniatura desde la vista actual',
    'pt-BR': 'Definir miniatura a partir da vista atual',
    fr: 'Définir la miniature depuis la vue actuelle'
  },
  meshThumbnailUpdated: {
    en: 'Thumbnail updated',
    es: 'Miniatura actualizada',
    'pt-BR': 'Miniatura atualizada',
    fr: 'Miniature mise à jour'
  },
  meshDownload: {
    en: 'Download',
    es: 'Descargar',
    'pt-BR': 'Baixar',
    fr: 'Télécharger'
  },
  meshDownloadOriginal: {
    en: 'Download Original',
    es: 'Descargar original',
    'pt-BR': 'Baixar original',
    fr: "Télécharger l'original"
  },
  meshDownloadOptimized: {
    en: 'Download Optimized',
    es: 'Descargar optimizado',
    'pt-BR': 'Baixar otimizado',
    fr: 'Télécharger la version optimisée'
  },
  meshPlaceInScene: {
    en: 'Place in scene',
    es: 'Colocar en la escena',
    'pt-BR': 'Colocar na cena',
    fr: 'Placer dans la scène'
  },
  meshSaveFailed: {
    en: 'Save failed',
    es: 'Error al guardar',
    'pt-BR': 'Falha ao salvar',
    fr: "Échec de l'enregistrement"
  },
  meshDeleteFailed: {
    en: 'Delete failed',
    es: 'Error al eliminar',
    'pt-BR': 'Falha ao excluir',
    fr: 'Échec de la suppression'
  },
  meshRestoreFailed: {
    en: 'Restore failed',
    es: 'Error al restaurar',
    'pt-BR': 'Falha ao restaurar',
    fr: 'Échec de la restauration'
  },
  meshCaptureFailed: {
    en: 'Could not capture the current view — wait for the splat to finish rendering, then try again.',
    es: 'No se pudo capturar la vista actual: espera a que el splat termine de renderizarse e inténtalo de nuevo.',
    'pt-BR':
      'Não foi possível capturar a vista atual — aguarde o splat terminar de renderizar e tente novamente.',
    fr: 'Impossible de capturer la vue actuelle — attendez la fin du rendu du splat, puis réessayez.'
  },
  meshRestoreQuota: {
    en: 'Not enough storage to restore ({needed} MB needed; {used} / {limit} MB used). Delete other assets or upgrade.',
    es: 'No hay espacio suficiente para restaurar ({needed} MB necesarios; {used} / {limit} MB usados). Elimina otros recursos o mejora tu plan.',
    'pt-BR':
      'Espaço insuficiente para restaurar ({needed} MB necessários; {used} / {limit} MB usados). Exclua outros recursos ou faça upgrade.',
    fr: "Stockage insuffisant pour restaurer ({needed} Mo nécessaires ; {used} / {limit} Mo utilisés). Supprimez d'autres actifs ou changez d'offre."
  },
  meshAttribution: {
    en: 'Attribution',
    es: 'Atribución',
    'pt-BR': 'Atribuição',
    fr: 'Attribution'
  },
  meshEdit: {
    en: 'Edit',
    es: 'Editar',
    'pt-BR': 'Editar',
    fr: 'Modifier'
  },
  meshNoAttribution: {
    en: 'No attribution info.',
    es: 'Sin información de atribución.',
    'pt-BR': 'Sem informações de atribuição.',
    fr: "Aucune information d'attribution."
  },
  meshNoAttributionHint: {
    en: 'Click Edit to add one.',
    es: 'Haz clic en Editar para añadir una.',
    'pt-BR': 'Clique em Editar para adicionar uma.',
    fr: 'Cliquez sur Modifier pour en ajouter une.'
  },
  meshAuthor: {
    en: 'Author',
    es: 'Autor',
    'pt-BR': 'Autor',
    fr: 'Auteur'
  },
  meshLicense: {
    en: 'License',
    es: 'Licencia',
    'pt-BR': 'Licença',
    fr: 'Licence'
  },
  meshSourceUrl: {
    en: 'Source URL',
    es: 'URL de origen',
    'pt-BR': 'URL de origem',
    fr: 'URL source'
  },
  meshLicensePlaceholder: {
    en: 'e.g. CC-BY-4.0',
    es: 'p. ej. CC-BY-4.0',
    'pt-BR': 'ex.: CC-BY-4.0',
    fr: 'p. ex. CC-BY-4.0'
  },
  meshFieldSource: {
    en: 'Source:',
    es: 'Origen:',
    'pt-BR': 'Origem:',
    fr: 'Source :'
  },
  meshFieldGenerator: {
    en: 'Generator:',
    es: 'Generador:',
    'pt-BR': 'Gerador:',
    fr: 'Générateur :'
  },
  meshViewOn: {
    en: 'View on {source}',
    es: 'Ver en {source}',
    'pt-BR': 'Ver em {source}',
    fr: 'Voir sur {source}'
  },
  meshViewSource: {
    en: 'View source',
    es: 'Ver origen',
    'pt-BR': 'Ver origem',
    fr: 'Voir la source'
  },

  // Cloud scene loading (json-utils_1.1.js): progress shown by
  // LoadingSceneModal, errors shown in its dialog and as toasts.
  sceneLoading: {
    en: 'Loading scene...',
    es: 'Cargando escena...',
    'pt-BR': 'Carregando cena...',
    fr: 'Chargement de la scène...'
  },
  sceneCreating: {
    en: 'Creating scene...',
    es: 'Creando escena...',
    'pt-BR': 'Criando cena...',
    fr: 'Création de la scène...'
  },
  sceneFinalizing: {
    en: 'Finalizing...',
    es: 'Finalizando...',
    'pt-BR': 'Finalizando...',
    fr: 'Finalisation...'
  },
  sceneLoaded: {
    en: 'Scene loaded',
    es: 'Escena cargada',
    'pt-BR': 'Cena carregada',
    fr: 'Scène chargée'
  },
  sceneInvalidData: {
    en: 'Could not read scene data.',
    es: 'No se pudieron leer los datos de la escena.',
    'pt-BR': 'Não foi possível ler os dados da cena.',
    fr: 'Impossible de lire les données de la scène.'
  },
  sceneInvalidDataToast: {
    en: 'Error trying to load scene: invalid scene data.',
    es: 'Error al cargar la escena: datos de escena no válidos.',
    'pt-BR': 'Erro ao carregar a cena: dados de cena inválidos.',
    fr: 'Erreur lors du chargement de la scène : données de scène non valides.'
  },
  sceneNotFound: {
    en: 'Scene not found.',
    es: 'Escena no encontrada.',
    'pt-BR': 'Cena não encontrada.',
    fr: 'Scène introuvable.'
  },
  sceneNotFoundToast: {
    en: 'Error trying to load scene: Resource not found.',
    es: 'Error al cargar la escena: recurso no encontrado.',
    'pt-BR': 'Erro ao carregar a cena: recurso não encontrado.',
    fr: 'Erreur lors du chargement de la scène : ressource introuvable.'
  },
  sceneConnectionError: {
    en: 'Could not connect to server.',
    es: 'No se pudo conectar con el servidor.',
    'pt-BR': 'Não foi possível conectar ao servidor.',
    fr: 'Impossible de se connecter au serveur.'
  },
  sceneFetchError: {
    en: 'Could not fetch scene.',
    es: 'No se pudo obtener la escena.',
    'pt-BR': 'Não foi possível obter a cena.',
    fr: 'Impossible de récupérer la scène.'
  },

  // Scenes and layers loaded from the URL hash (json-utils_1.1.js).
  managedStreetLoadingFromUrl: {
    en: 'Loading Managed Street JSON from URL',
    es: 'Cargando el JSON de la calle gestionada desde la URL',
    'pt-BR': 'Carregando o JSON da rua gerenciada a partir da URL',
    fr: "Chargement du JSON de la rue gérée depuis l'URL"
  },
  parityFixtureLoading: {
    en: 'Loading parity fixture: {slug}',
    es: 'Cargando el fixture de paridad: {slug}',
    'pt-BR': 'Carregando o fixture de paridade: {slug}',
    fr: 'Chargement du fixture de parité : {slug}'
  },
  geojsonInvalidJson: {
    en: 'Error parsing GeoJSON from URL: Invalid JSON format',
    es: 'Error al analizar el GeoJSON de la URL: formato JSON no válido',
    'pt-BR': 'Erro ao analisar o GeoJSON da URL: formato JSON inválido',
    fr: "Erreur d'analyse du GeoJSON de l'URL : format JSON non valide"
  },
  geojsonNoFeatures: {
    en: 'Invalid GeoJSON: No valid features found',
    es: 'GeoJSON no válido: no se encontraron entidades válidas',
    'pt-BR': 'GeoJSON inválido: nenhuma feição válida encontrada',
    fr: 'GeoJSON non valide : aucune entité valide trouvée'
  },
  geojsonNoPolygons: {
    en: 'No valid polygon features found in GeoJSON',
    es: 'No se encontraron polígonos válidos en el GeoJSON',
    'pt-BR': 'Nenhum polígono válido encontrado no GeoJSON',
    fr: 'Aucun polygone valide trouvé dans le GeoJSON'
  },
  // {count} without a plural form: formatSharedMessage has no ICU plurals.
  geojsonLoadedFromUrl: {
    en: 'GeoJSON loaded from URL. Polygon features: {count}.',
    es: 'GeoJSON cargado desde la URL. Polígonos: {count}.',
    'pt-BR': 'GeoJSON carregado a partir da URL. Polígonos: {count}.',
    fr: "GeoJSON chargé depuis l'URL. Polygones : {count}."
  },

  // Toasts when AI renders end (#2267). Counts have no plural form, as above.
  aiRenderFailed: {
    en: 'AI render failed: {reason}',
    es: 'El render con IA falló: {reason}',
    'pt-BR': 'A renderização com IA falhou: {reason}',
    fr: 'Le rendu IA a échoué : {reason}'
  },
  aiRendersSaved: {
    en: 'AI renders saved to your gallery: {count}.',
    es: 'Renders con IA guardados en tu galería: {count}.',
    'pt-BR': 'Renderizações com IA salvas na sua galeria: {count}.',
    fr: 'Rendus IA enregistrés dans votre galerie : {count}.'
  },
  aiRendersPartlyFailed: {
    en: 'AI renders finished. Saved: {succeeded}. Failed: {failed}.',
    es: 'Renders con IA terminados. Guardados: {succeeded}. Fallidos: {failed}.',
    'pt-BR':
      'Renderizações com IA concluídas. Salvas: {succeeded}. Com falha: {failed}.',
    fr: 'Rendus IA terminés. Enregistrés : {succeeded}. Échoués : {failed}.'
  },

  // Team asset library (#1267 Phase 4), in the Assets panel and asset details.
  meshOwnerTeam: {
    en: '{team} (team library)',
    es: '{team} (biblioteca del equipo)',
    'pt-BR': '{team} (biblioteca da equipe)',
    fr: "{team} (bibliothèque de l'équipe)"
  },
  assetLibrary: {
    en: 'Library',
    es: 'Biblioteca',
    'pt-BR': 'Biblioteca',
    fr: 'Bibliothèque'
  },
  assetLibraryMine: {
    en: 'My assets',
    es: 'Mis recursos',
    'pt-BR': 'Meus recursos',
    fr: 'Mes ressources'
  },
  assetLibraryTeam: {
    en: "{team}'s library",
    es: 'Biblioteca de {team}',
    'pt-BR': 'Biblioteca de {team}',
    fr: 'Bibliothèque de {team}'
  },
  teamLibraryUsage: {
    en: 'Team library: {used} used',
    es: 'Biblioteca del equipo: {used} usados',
    'pt-BR': 'Biblioteca da equipe: {used} usados',
    fr: "Bibliothèque de l'équipe : {used} utilisés"
  },
  teamLibraryEmpty: {
    en: "Nothing in this team's library yet. Upload an asset here, or open one of your assets and choose “Add to team library”.",
    es: 'Aún no hay nada en la biblioteca de este equipo. Sube un recurso aquí, o abre uno de tus recursos y elige “Añadir a la biblioteca del equipo”.',
    'pt-BR':
      'Ainda não há nada na biblioteca desta equipe. Envie um recurso aqui, ou abra um dos seus recursos e escolha “Adicionar à biblioteca da equipe”.',
    fr: "Rien dans la bibliothèque de cette équipe pour l'instant. Importez une ressource ici, ou ouvrez une de vos ressources et choisissez « Ajouter à la bibliothèque de l'équipe »."
  },
  teamLibraryAddTo: {
    en: 'Add to team library',
    es: 'Añadir a la biblioteca del equipo',
    'pt-BR': 'Adicionar à biblioteca da equipe',
    fr: "Ajouter à la bibliothèque de l'équipe"
  },
  teamLibraryAddToTeam: {
    en: "Add to {team}'s library",
    es: 'Añadir a la biblioteca de {team}',
    'pt-BR': 'Adicionar à biblioteca de {team}',
    fr: 'Ajouter à la bibliothèque de {team}'
  },
  teamLibraryAddHint: {
    en: "Copies this asset into the team's library, where every member can use it. Your own copy stays.",
    es: 'Copia este recurso en la biblioteca del equipo, donde todos los miembros pueden usarlo. Tu copia se queda.',
    'pt-BR':
      'Copia este recurso para a biblioteca da equipe, onde todos os membros podem usá-lo. Sua cópia continua com você.',
    fr: "Copie cette ressource dans la bibliothèque de l'équipe, où chaque membre peut l'utiliser. Votre copie reste."
  },
  teamLibraryChooseTeam: {
    en: 'Team',
    es: 'Equipo',
    'pt-BR': 'Equipe',
    fr: 'Équipe'
  },
  teamLibraryAdded: {
    en: "Added to {team}'s library.",
    es: 'Añadido a la biblioteca de {team}.',
    'pt-BR': 'Adicionado à biblioteca de {team}.',
    fr: 'Ajouté à la bibliothèque de {team}.'
  },
  teamLibraryWorking: {
    en: 'Working…',
    es: 'Procesando…',
    'pt-BR': 'Processando…',
    fr: 'En cours…'
  },
  teamLibraryIn: {
    en: "In {team}'s library",
    es: 'En la biblioteca de {team}',
    'pt-BR': 'Na biblioteca de {team}',
    fr: 'Dans la bibliothèque de {team}'
  },
  teamLibraryAddedByCap: {
    en: 'Added by {name}',
    es: 'Añadido por {name}',
    'pt-BR': 'Adicionado por {name}',
    fr: 'Ajouté par {name}'
  },
  teamLibraryReplace: {
    en: 'Replace file',
    es: 'Reemplazar archivo',
    'pt-BR': 'Substituir arquivo',
    fr: 'Remplacer le fichier'
  },
  teamLibraryReplaceTitle: {
    en: 'Choose the new file',
    es: 'Elige el nuevo archivo',
    'pt-BR': 'Escolha o novo arquivo',
    fr: 'Choisissez le nouveau fichier'
  },
  teamLibraryReplaced: {
    en: 'File replaced. Scenes using this asset show it the next time they open.',
    es: 'Archivo reemplazado. Las escenas que usan este recurso lo mostrarán la próxima vez que se abran.',
    'pt-BR':
      'Arquivo substituído. As cenas que usam este recurso vão mostrá-lo na próxima vez que forem abertas.',
    fr: 'Fichier remplacé. Les scènes qui utilisent cette ressource l’afficheront à leur prochaine ouverture.'
  },
  teamLibraryRemove: {
    en: 'Remove from library',
    es: 'Quitar de la biblioteca',
    'pt-BR': 'Remover da biblioteca',
    fr: 'Retirer de la bibliothèque'
  },
  teamLibraryRemoveConfirm: {
    en: "Remove this asset from the team's library? Scenes already using it keep working for 30 days.",
    es: '¿Quitar este recurso de la biblioteca del equipo? Las escenas que ya lo usan siguen funcionando durante 30 días.',
    'pt-BR':
      'Remover este recurso da biblioteca da equipe? As cenas que já o usam continuam funcionando por 30 dias.',
    fr: "Retirer cette ressource de la bibliothèque de l'équipe ? Les scènes qui l'utilisent déjà continuent de fonctionner pendant 30 jours."
  },
  teamLibraryNotEditor: {
    en: "Only the team's owners, admins and members can do this.",
    es: 'Solo los propietarios, administradores y miembros del equipo pueden hacer esto.',
    'pt-BR':
      'Somente proprietários, administradores e membros da equipe podem fazer isso.',
    fr: "Seuls les propriétaires, administrateurs et membres de l'équipe peuvent faire cela."
  },
  teamLibraryOwnOnly: {
    en: 'In this team, members can only change the assets they added.',
    es: 'En este equipo, los miembros solo pueden cambiar los recursos que añadieron.',
    'pt-BR':
      'Nesta equipe, os membros só podem alterar os recursos que adicionaram.',
    fr: "Dans cette équipe, les membres ne peuvent modifier que les ressources qu'ils ont ajoutées."
  },
  teamLibraryNotManager: {
    en: 'Only owners and managers, or the member who added it, can remove this asset.',
    es: 'Solo los propietarios y gestores, o el miembro que lo añadió, pueden quitar este recurso.',
    'pt-BR':
      'Somente proprietários e gerentes, ou o membro que o adicionou, podem remover este recurso.',
    fr: "Seuls les propriétaires et gestionnaires, ou le membre qui l'a ajoutée, peuvent retirer cette ressource."
  },
  teamLibraryAssetNotFound: {
    en: 'This asset no longer exists.',
    es: 'Este recurso ya no existe.',
    'pt-BR': 'Este recurso não existe mais.',
    fr: "Cette ressource n'existe plus."
  },
  teamLibraryConverting: {
    en: 'This splat is still being optimized. Try again when it is done.',
    es: 'Este splat aún se está optimizando. Inténtalo de nuevo cuando termine.',
    'pt-BR':
      'Este splat ainda está sendo otimizado. Tente novamente quando terminar.',
    fr: "Ce splat est encore en cours d'optimisation. Réessayez quand ce sera fini."
  },
  teamLibraryTypeMismatch: {
    en: 'Choose an asset of the same kind.',
    es: 'Elige un recurso del mismo tipo.',
    'pt-BR': 'Escolha um recurso do mesmo tipo.',
    fr: 'Choisissez une ressource du même type.'
  },
  teamLibraryStorageFull: {
    en: "The team library's storage is full. Ask 3DStreet for more, or remove assets.",
    es: 'El almacenamiento de la biblioteca del equipo está lleno. Pide más a 3DStreet o quita recursos.',
    'pt-BR':
      'O armazenamento da biblioteca da equipe está cheio. Peça mais à 3DStreet ou remova recursos.',
    fr: "Le stockage de la bibliothèque de l'équipe est plein. Demandez-en plus à 3DStreet ou retirez des ressources."
  },
  teamLibraryInactive: {
    en: 'This team is inactive.',
    es: 'Este equipo está inactivo.',
    'pt-BR': 'Esta equipe está inativa.',
    fr: 'Cette équipe est inactive.'
  },
  teamLibraryFailed: {
    en: "Something went wrong with the team's library. Please try again.",
    es: 'Algo salió mal con la biblioteca del equipo. Inténtalo de nuevo.',
    'pt-BR': 'Algo deu errado com a biblioteca da equipe. Tente novamente.',
    fr: "Un problème est survenu avec la bibliothèque de l'équipe. Veuillez réessayer."
  },

  teamSceneNeedsTeamAsset: {
    en: "This scene belongs to a team: it can only use assets from the team's library. Add the asset to the team library first.",
    es: 'Esta escena pertenece a un equipo: solo puede usar recursos de la biblioteca del equipo. Primero añade el recurso a la biblioteca del equipo.',
    'pt-BR':
      'Esta cena pertence a uma equipe: ela só pode usar recursos da biblioteca da equipe. Primeiro adicione o recurso à biblioteca da equipe.',
    fr: "Cette scène appartient à une équipe : elle ne peut utiliser que des ressources de la bibliothèque de l'équipe. Ajoutez d'abord la ressource à la bibliothèque de l'équipe."
  },
  teamSceneUsesTeamLibrary: {
    en: "This scene belongs to {team}: only assets from {team}'s library can be placed in it. Open an asset and choose “Add to team library” to use it here.",
    es: 'Esta escena pertenece a {team}: solo se pueden colocar recursos de la biblioteca de {team}. Abre un recurso y elige “Añadir a la biblioteca del equipo” para usarlo aquí.',
    'pt-BR':
      'Esta cena pertence a {team}: só recursos da biblioteca de {team} podem ser colocados nela. Abra um recurso e escolha “Adicionar à biblioteca da equipe” para usá-lo aqui.',
    fr: "Cette scène appartient à {team} : seules les ressources de la bibliothèque de {team} peuvent y être placées. Ouvrez une ressource et choisissez « Ajouter à la bibliothèque de l'équipe » pour l'utiliser ici."
  },
  teamSceneAssetNotInLibrary: {
    en: "This asset isn't in the team's library, so other members may not see it. Open Details and add it to the team library: the team's copy will take its place.",
    es: 'Este recurso no está en la biblioteca del equipo, así que otros miembros podrían no verlo. Abre Detalles y añádelo a la biblioteca del equipo: la copia del equipo ocupará su lugar.',
    'pt-BR':
      'Este recurso não está na biblioteca da equipe, então outros membros podem não vê-lo. Abra Detalhes e adicione-o à biblioteca da equipe: a cópia da equipe vai substituí-lo.',
    fr: "Cette ressource n'est pas dans la bibliothèque de l'équipe, d'autres membres risquent de ne pas la voir. Ouvrez Détails et ajoutez-la à la bibliothèque de l'équipe : la copie de l'équipe prendra sa place."
  },

  // Another member's personal asset in a team scene: only its owner can copy
  // it to the team library; other editors can replace it with a team asset.
  teamSceneAssetOfMember: {
    en: "This asset is in another member's personal library, not the team's, so it breaks for everyone if they delete it. Only they can add it to the team library, or you can replace it.",
    es: 'Este recurso está en la biblioteca personal de otro miembro, no en la del equipo, así que dejará de funcionar para todos si lo elimina. Solo esa persona puede añadirlo a la biblioteca del equipo, o puedes reemplazarlo.',
    'pt-BR':
      'Este recurso está na biblioteca pessoal de outro membro, não na da equipe, então deixa de funcionar para todos se ele o excluir. Só essa pessoa pode adicioná-lo à biblioteca da equipe, ou você pode substituí-lo.',
    fr: "Cette ressource est dans la bibliothèque personnelle d'un autre membre, pas dans celle de l'équipe : elle ne fonctionnera plus pour personne s'il la supprime. Seule cette personne peut l'ajouter à la bibliothèque de l'équipe, ou vous pouvez la remplacer."
  },
  teamSceneCopyAssets: {
    en: "Copy scene's assets to team library",
    es: 'Copiar los recursos de la escena a la biblioteca del equipo',
    'pt-BR': 'Copiar os recursos da cena para a biblioteca da equipe',
    fr: "Copier les ressources de la scène dans la bibliothèque de l'équipe"
  },
  teamSceneCopyingAssets: {
    en: 'Copying…',
    es: 'Copiando…',
    'pt-BR': 'Copiando…',
    fr: 'Copie en cours…'
  },
  teamSceneAssetNotCreators: {
    en: "This asset belongs to a member other than the scene's creator, so it wasn't copied. Only they can add it to the team library, or you can replace it.",
    es: 'Este recurso pertenece a un miembro distinto del creador de la escena, así que no se copió. Solo esa persona puede añadirlo a la biblioteca del equipo, o puedes reemplazarlo.',
    'pt-BR':
      'Este recurso pertence a um membro diferente do criador da cena, então não foi copiado. Só essa pessoa pode adicioná-lo à biblioteca da equipe, ou você pode substituí-lo.',
    fr: "Cette ressource appartient à un membre autre que le créateur de la scène : elle n'a pas été copiée. Seule cette personne peut l'ajouter à la bibliothèque de l'équipe, ou vous pouvez la remplacer."
  },

  // Team AI token wallets (#1267 Phase 3), in the token card.
  teamTokensPaidBy: {
    en: 'Paid by {team}',
    es: 'Pagado por {team}',
    'pt-BR': 'Pago por {team}',
    fr: 'Payé par {team}'
  },
  teamTokensMemberLimit: {
    en: 'Your monthly limit: {used} of {cap} used',
    es: 'Tu límite mensual: {used} de {cap} usados',
    'pt-BR': 'Seu limite mensal: {used} de {cap} usados',
    fr: 'Votre limite mensuelle : {used} sur {cap} utilisés'
  },
  teamTokensCapReached: {
    en: "You've reached your monthly limit of {cap} AI tokens for {team}.",
    es: 'Alcanzaste tu límite mensual de {cap} tokens de IA en {team}.',
    'pt-BR': 'Você atingiu seu limite mensal de {cap} tokens de IA em {team}.',
    fr: 'Vous avez atteint votre limite mensuelle de {cap} jetons IA pour {team}.'
  },
  teamTokensUsedUp: {
    en: "{team}'s AI tokens are used up for this month.",
    es: 'Los tokens de IA de {team} se agotaron este mes.',
    'pt-BR': 'Os tokens de IA de {team} acabaram neste mês.',
    fr: 'Les jetons IA de {team} sont épuisés pour ce mois-ci.'
  },
  teamTokensAskManagers: {
    en: "Ask the team's owners or managers for more.",
    es: 'Pide más a los propietarios o gestores del equipo.',
    'pt-BR': 'Peça mais aos proprietários ou gerentes da equipe.',
    fr: "Demandez-en davantage aux propriétaires ou aux gestionnaires de l'équipe."
  },
  teamTokensUseMine: {
    en: 'Switch to Personal (my own tokens)',
    es: 'Cambiar a Personal (mis propios tokens)',
    'pt-BR': 'Mudar para Pessoal (meus próprios tokens)',
    fr: 'Passer en Personnel (mes propres jetons)'
  },
  teamInactive: {
    en: "{team} is inactive, so it can't pay for AI generations.",
    es: '{team} está inactivo, así que no puede pagar generaciones con IA.',
    'pt-BR': '{team} está inativa, então não pode pagar gerações com IA.',
    fr: '{team} est inactive et ne peut donc pas payer les générations IA.'
  },
  // Joined a team by email domain at sign-in (docs/orgs.md)
  teamJoined: {
    en: 'You joined {team} through your email domain. Pick it in the profile menu to work in it.',
    es: 'Te uniste a {team} por el dominio de tu correo. Elígelo en el menú de perfil para trabajar en él.',
    'pt-BR':
      'Você entrou em {team} pelo domínio do seu e-mail. Escolha a equipe no menu do perfil para trabalhar nela.',
    fr: 'Vous avez rejoint {team} grâce au domaine de votre e-mail. Choisissez cette équipe dans le menu du profil pour y travailler.'
  },
  teamJoinedActive: {
    en: 'You joined {team} through your email domain. New work goes there. Switch in the profile menu.',
    es: 'Te uniste a {team} por el dominio de tu correo. El trabajo nuevo va allí. Puedes cambiarlo en el menú de perfil.',
    'pt-BR':
      'Você entrou em {team} pelo domínio do seu e-mail. Os novos trabalhos vão para lá. Você pode mudar no menu do perfil.',
    fr: 'Vous avez rejoint {team} grâce au domaine de votre e-mail. Vos nouveaux travaux y sont enregistrés. Vous pouvez changer dans le menu du profil.'
  },
  teamInactiveLabel: {
    en: 'Inactive',
    es: 'Inactivo',
    'pt-BR': 'Inativa',
    fr: 'Inactive'
  },
  teamInactiveNotSaved: {
    en: "Not saved: {team} is inactive, so its scenes can't be changed.",
    es: 'No se guardó: {team} está inactivo y sus escenas no se pueden cambiar.',
    'pt-BR':
      'Não foi salvo: {team} está inativa e suas cenas não podem ser alteradas.',
    fr: 'Non enregistré : {team} est inactive, ses scènes ne peuvent pas être modifiées.'
  },
  teamInactiveNewScene: {
    en: '{team} is inactive. Switch to Personal in the profile menu to save a new scene.',
    es: '{team} está inactivo. Cambia a Personal en el menú del perfil para guardar una escena nueva.',
    'pt-BR':
      '{team} está inativa. Mude para Pessoal no menu do perfil para salvar uma nova cena.',
    fr: '{team} est inactive. Passez en Personnel dans le menu du profil pour enregistrer une nouvelle scène.'
  },
  teamContactQuestion: {
    en: 'Need this for a team?',
    es: '¿Lo necesitas para un equipo?',
    'pt-BR': 'Precisa disso para uma equipe?',
    fr: 'Pour une équipe ?'
  },
  teamContactAction: {
    en: 'Contact us',
    es: 'Contáctanos',
    'pt-BR': 'Fale conosco',
    fr: 'Contactez-nous'
  },
  teamContactManager: {
    en: 'Contact 3DStreet',
    es: 'Contactar con 3DStreet',
    'pt-BR': 'Falar com a 3DStreet',
    fr: 'Contacter 3DStreet'
  },
  teamTokensHint: {
    en: "Your team pays your AI generations, in its scenes and your own. For more tokens, ask your team's owners or managers.",
    es: 'Tu equipo paga tus generaciones con IA, en sus escenas y en las tuyas. Para obtener más tokens, pide a los propietarios o gestores de tu equipo.',
    'pt-BR':
      'Sua equipe paga suas gerações com IA, nas cenas dela e nas suas. Para obter mais tokens, peça aos proprietários ou gerentes da equipe.',
    fr: 'Votre équipe paie vos générations IA, dans ses scènes comme dans les vôtres. Pour plus de jetons, demandez aux propriétaires ou aux gestionnaires de votre équipe.'
  },

  // Team scenes (#1267 Phase 2), shown by saveScene (editor/lib/SceneUtils.js).
  // Why the scene can't be edited (#2196): the viewer's header, and refused
  // commands and AI tools.
  viewOnlyOtherScene: {
    en: "View only: this is someone else's scene.",
    es: 'Solo lectura: esta escena es de otra persona.',
    'pt-BR': 'Somente leitura: esta cena é de outra pessoa.',
    fr: "Lecture seule : cette scène appartient à quelqu'un d'autre."
  },
  viewOnlySignedOut: {
    en: 'View only: sign in to edit this scene if it is yours, or to make a copy.',
    es: 'Solo lectura: inicia sesión para editar esta escena si es tuya o para hacer una copia.',
    'pt-BR':
      'Somente leitura: entre para editar esta cena, se for sua, ou para fazer uma cópia.',
    fr: 'Lecture seule : connectez-vous pour modifier cette scène si elle est à vous, ou pour en faire une copie.'
  },
  viewOnlySignedOutNoCopy: {
    en: 'View only: sign in to edit this scene if it is yours. The author has turned off copies.',
    es: 'Solo lectura: inicia sesión para editar esta escena si es tuya. El autor ha desactivado las copias.',
    'pt-BR':
      'Somente leitura: entre para editar esta cena, se for sua. O autor desativou as cópias.',
    fr: "Lecture seule : connectez-vous pour modifier cette scène si elle est à vous. L'auteur a désactivé les copies."
  },
  viewOnlyCopiesOff: {
    en: 'The author has turned off copies.',
    es: 'El autor ha desactivado las copias.',
    'pt-BR': 'O autor desativou as cópias.',
    fr: "L'auteur a désactivé les copies."
  },
  viewOnlyTeamViewer: {
    en: "View only: you're a viewer on this team.",
    es: 'Solo lectura: eres lector en este equipo.',
    'pt-BR': 'Somente leitura: você é leitor nesta equipe.',
    fr: 'Lecture seule : vous êtes lecteur dans cette équipe.'
  },
  viewOnlyTeamInactive: {
    en: "View only: this team's plan is inactive.",
    es: 'Solo lectura: el plan de este equipo está inactivo.',
    'pt-BR': 'Somente leitura: o plano desta equipe está inativo.',
    fr: 'Lecture seule : le forfait de cette équipe est inactif.'
  },
  viewOnlyOwnOnly: {
    en: 'View only: only its creator and managers can edit this scene.',
    es: 'Solo lectura: solo su creador y los gestores pueden editar esta escena.',
    'pt-BR':
      'Somente leitura: só quem criou esta cena e os gerentes podem editá-la.',
    fr: 'Lecture seule : seuls son créateur et les gestionnaires peuvent modifier cette scène.'
  },
  viewOnlyLocked: {
    en: 'View only: {name} is editing this scene.',
    es: 'Solo lectura: {name} está editando esta escena.',
    'pt-BR': 'Somente leitura: {name} está editando esta cena.',
    fr: 'Lecture seule : {name} est en train de modifier cette scène.'
  },
  viewOnlyAcquiring: {
    en: 'View only: checking whether someone else is editing.',
    es: 'Solo lectura: comprobando si otra persona está editando.',
    'pt-BR': 'Somente leitura: verificando se outra pessoa está editando.',
    fr: "Lecture seule : vérification qu'aucune autre personne ne modifie la scène."
  },
  someoneName: {
    en: 'Someone',
    es: 'Alguien',
    'pt-BR': 'Alguém',
    fr: "Quelqu'un"
  },
  teamSceneLocked: {
    en: 'Not saved: {name} is editing this scene.',
    es: 'No se guardó: {name} está editando esta escena.',
    'pt-BR': 'Não foi salvo: {name} está editando esta cena.',
    fr: 'Non enregistré : {name} est en train de modifier cette scène.'
  },
  teamSceneViewOnly: {
    en: 'Not saved: you can view this team scene, but not edit it.',
    es: 'No se guardó: puedes ver esta escena del equipo, pero no editarla.',
    'pt-BR':
      'Não foi salvo: você pode ver esta cena da equipe, mas não editá-la.',
    fr: "Non enregistré : vous pouvez voir cette scène de l'équipe, mais pas la modifier."
  },
  teamSceneNoCopy: {
    en: "A viewer can't copy a team-only scene.",
    es: 'Un lector no puede copiar una escena solo para el equipo.',
    'pt-BR': 'Um leitor não pode copiar uma cena só da equipe.',
    fr: "Un lecteur ne peut pas copier une scène réservée à l'équipe."
  },

  // Scene visibility (#1267), shown outside React: the scene loader
  // (json-utils_1.1.js) and saveScene (editor/lib/SceneUtils.js).
  privateSceneNotAuthor: {
    en: 'This scene is private. Only its author can open it.',
    es: 'Esta escena es privada. Solo su autor puede abrirla.',
    'pt-BR': 'Esta cena é privada. Só o autor pode abri-la.',
    fr: "Cette scène est privée. Seul son auteur peut l'ouvrir."
  },
  privateSceneNotMember: {
    en: 'This scene is team-only. Only members of its team can open it.',
    es: 'Esta escena es solo para el equipo. Solo los miembros de su equipo pueden abrirla.',
    'pt-BR':
      'Esta cena é só da equipe. Somente os membros da equipe podem abri-la.',
    fr: "Cette scène est réservée à l'équipe. Seuls les membres de son équipe peuvent l'ouvrir."
  },
  privateSceneEmbed: {
    en: 'This scene is private and cannot be embedded.',
    es: 'Esta escena es privada y no se puede insertar.',
    'pt-BR': 'Esta cena é privada e não pode ser incorporada.',
    fr: 'Cette scène est privée et ne peut pas être intégrée.'
  },
  // A new scene's save was still uploading its images (SceneUtils).
  sceneChangedBeforeSave: {
    en: 'The previous scene was not saved: another scene was opened first.',
    es: 'La escena anterior no se guardó: se abrió otra escena antes.',
    'pt-BR': 'A cena anterior não foi salva: outra cena foi aberta antes.',
    fr: "La scène précédente n'a pas été enregistrée : une autre scène a été ouverte avant."
  },
  // After a new scene or a copy is saved (SceneUtils saveScene).
  sceneSavedToMine: {
    en: 'Saved “{title}” to My Scenes.',
    es: 'Se guardó «{title}» en Mis escenas.',
    'pt-BR': '“{title}” foi salva em Minhas cenas.',
    fr: '« {title} » enregistrée dans Mes scènes.'
  },
  sceneSavedToTeam: {
    en: 'Saved “{title}” to {team}.',
    es: 'Se guardó «{title}» en {team}.',
    'pt-BR': '“{title}” foi salva em {team}.',
    fr: '« {title} » enregistrée dans {team}.'
  },
  restrictedSceneCopyNeedsPro: {
    en: 'Copying an unlisted or private scene requires Pro. Nothing was saved.',
    es: 'Copiar una escena no listada o privada requiere Pro. No se guardó nada.',
    'pt-BR':
      'Copiar uma cena não listada ou privada requer o Pro. Nada foi salvo.',
    fr: "Copier une scène non listée ou privée nécessite Pro. Rien n'a été enregistré."
  },
  // In-app dialog (prompt/confirm/alert replacement, #2192)
  dialogOk: {
    en: 'OK',
    es: 'Aceptar',
    'pt-BR': 'OK',
    fr: 'OK'
  },
  dialogConfirm: {
    en: 'Confirm',
    es: 'Confirmar',
    'pt-BR': 'Confirmar',
    fr: 'Confirmer'
  },
  dialogDelete: {
    en: 'Delete',
    es: 'Eliminar',
    'pt-BR': 'Excluir',
    fr: 'Supprimer'
  },
  dialogRemove: {
    en: 'Remove',
    es: 'Quitar',
    'pt-BR': 'Remover',
    fr: 'Retirer'
  },
  dialogAdd: {
    en: 'Add',
    es: 'Añadir',
    'pt-BR': 'Adicionar',
    fr: 'Ajouter'
  },
  dialogImport: {
    en: 'Import',
    es: 'Importar',
    'pt-BR': 'Importar',
    fr: 'Importer'
  },
  dialogSave: {
    en: 'Save',
    es: 'Guardar',
    'pt-BR': 'Salvar',
    fr: 'Enregistrer'
  },
  dialogRequired: {
    en: 'Enter a value.',
    es: 'Introduce un valor.',
    'pt-BR': 'Insira um valor.',
    fr: 'Saisissez une valeur.'
  },
  dialogInvalid: {
    en: 'That value is not valid.',
    es: 'Ese valor no es válido.',
    'pt-BR': 'Esse valor não é válido.',
    fr: "Cette valeur n'est pas valide."
  },
  dialogInvalidUrl: {
    en: 'Enter a link that starts with http:// or https://',
    es: 'Introduce un enlace que empiece por http:// o https://',
    'pt-BR': 'Insira um link que comece com http:// ou https://',
    fr: 'Saisissez un lien commençant par http:// ou https://'
  },
  importStreetmixTitle: {
    en: 'Import from Streetmix',
    es: 'Importar desde Streetmix',
    'pt-BR': 'Importar do Streetmix',
    fr: 'Importer depuis Streetmix'
  },
  importStreetmixLabel: {
    en: 'Streetmix URL',
    es: 'URL de Streetmix',
    'pt-BR': 'URL do Streetmix',
    fr: 'URL Streetmix'
  },
  importStreetmixInvalid: {
    en: 'Enter a streetmix.net link',
    es: 'Introduce un enlace de streetmix.net',
    'pt-BR': 'Insira um link do streetmix.net',
    fr: 'Saisissez un lien streetmix.net'
  },
  importStreetplanTitle: {
    en: 'Import from StreetPlan',
    es: 'Importar desde StreetPlan',
    'pt-BR': 'Importar do StreetPlan',
    fr: 'Importer depuis StreetPlan'
  },
  importStreetplanLabel: {
    en: 'StreetPlan URL',
    es: 'URL de StreetPlan',
    'pt-BR': 'URL do StreetPlan',
    fr: 'URL StreetPlan'
  },
  importStreetplanInvalid: {
    en: 'Enter a streetplan.net link',
    es: 'Introduce un enlace de streetplan.net',
    'pt-BR': 'Insira um link do streetplan.net',
    fr: 'Saisissez un lien streetplan.net'
  },
  panoramaTitle: {
    en: 'Add 360° panorama',
    es: 'Añadir panorama 360°',
    'pt-BR': 'Adicionar panorama 360°',
    fr: 'Ajouter un panorama 360°'
  },
  panoramaLabel: {
    en: 'URL of a 360° panorama image',
    es: 'URL de una imagen panorámica 360°',
    'pt-BR': 'URL de uma imagem panorâmica 360°',
    fr: "URL d'une image panoramique 360°"
  },
  svgExtrudeTitle: {
    en: 'Create extruded SVG',
    es: 'Crear SVG extruido',
    'pt-BR': 'Criar SVG extrudado',
    fr: 'Créer un SVG extrudé'
  },
  svgExtrudeLabel: {
    en: 'SVG markup (paste a full <svg> element)',
    es: 'Código SVG (pega un elemento <svg> completo)',
    'pt-BR': 'Código SVG (cole um elemento <svg> completo)',
    fr: 'Code SVG (collez un élément <svg> complet)'
  },
  svgExtrudeInvalid: {
    en: 'Paste markup that contains an <svg> element.',
    es: 'Pega un código que contenga un elemento <svg>.',
    'pt-BR': 'Cole um código que contenha um elemento <svg>.',
    fr: 'Collez un code contenant un élément <svg>.'
  },
  saveSceneAsTitle: {
    en: 'Save scene as',
    es: 'Guardar escena como',
    'pt-BR': 'Salvar cena como',
    fr: 'Enregistrer la scène sous'
  },
  saveSceneAsLabel: {
    en: 'Scene title',
    es: 'Título de la escena',
    'pt-BR': 'Título da cena',
    fr: 'Titre de la scène'
  },
  removeEntityTitle: {
    en: 'Remove "{name}"?',
    es: '¿Quitar "{name}"?',
    'pt-BR': 'Remover "{name}"?',
    fr: 'Retirer « {name} » ?'
  },
  removeEntityMessage: {
    en: 'You can undo this with Ctrl+Z.',
    es: 'Puedes deshacerlo con Ctrl+Z.',
    'pt-BR': 'Você pode desfazer com Ctrl+Z.',
    fr: 'Vous pouvez annuler avec Ctrl+Z.'
  },
  removeComponentTitle: {
    en: 'Remove component "{name}"?',
    es: '¿Quitar el componente "{name}"?',
    'pt-BR': 'Remover o componente "{name}"?',
    fr: 'Retirer le composant « {name} » ?'
  },
  removeComponentWarning: {
    en: 'This may cause problems or corrupt your scene. Remove components with caution.',
    es: 'Esto puede causar problemas o dañar tu escena. Quita componentes con precaución.',
    'pt-BR':
      'Isso pode causar problemas ou corromper sua cena. Remova componentes com cuidado.',
    fr: 'Cela peut causer des problèmes ou corrompre votre scène. Retirez des composants avec prudence.'
  },
  deleteSceneConfirm: {
    en: 'Delete "{name}"? This cannot be undone.',
    es: '¿Eliminar "{name}"? No se puede deshacer.',
    'pt-BR': 'Excluir "{name}"? Isso não pode ser desfeito.',
    fr: 'Supprimer « {name} » ? Cette action est irréversible.'
  },
  deleteItemConfirm: {
    en: 'Delete this item? This cannot be undone.',
    es: '¿Eliminar este elemento? No se puede deshacer.',
    'pt-BR': 'Excluir este item? Isso não pode ser desfeito.',
    fr: 'Supprimer cet élément ? Cette action est irréversible.'
  },
  undoDisabledWhilePlaying: {
    en: 'Undo/Redo is disabled while the scene is playing.',
    es: 'Deshacer/Rehacer está desactivado mientras se reproduce la escena.',
    'pt-BR':
      'Desfazer/Refazer fica desativado enquanto a cena está em reprodução.',
    fr: 'Annuler/Rétablir est désactivé pendant la lecture de la scène.'
  }
};

/**
 * Resolves a shared message id to the active locale's string, interpolating
 * simple {placeholder} values. Unknown ids return the id itself (loud enough
 * to spot in the UI, safe enough not to crash).
 */
export function formatSharedMessage(
  id,
  values,
  { locale = getActiveLocale() } = {}
) {
  const entry = SHARED_MESSAGES[id];
  if (!entry) return id;
  const template = entry[locale] || entry[DEFAULT_LOCALE];
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? String(values[key]) : match
  );
}

/**
 * The editor dispatches this on its language switcher so shared components
 * (which don't subscribe to the editor's Zustand store) re-render with the new
 * language. The generator has no switcher — its locale is fixed per page load.
 */
export const LOCALE_CHANGED_EVENT = '3dstreet-locale-changed';

export function notifyLocaleChanged() {
  try {
    window.dispatchEvent(new Event(LOCALE_CHANGED_EVENT));
  } catch {
    // window unavailable (tests/SSR)
  }
}

function subscribeToLocale(callback) {
  window.addEventListener(LOCALE_CHANGED_EVENT, callback);
  // Cross-tab: another tab persisted a new locale to localStorage.
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(LOCALE_CHANGED_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

/**
 * The active shared locale as React state — re-renders on locale change.
 */
export function useSharedLocale() {
  return useSyncExternalStore(
    subscribeToLocale,
    getActiveLocale,
    () => DEFAULT_LOCALE
  );
}

/**
 * Returns a `t(id, values)` bound to the live locale for use in shared React
 * components.
 */
export function useSharedMessages() {
  const locale = useSharedLocale();
  return useCallback(
    (id, values) => formatSharedMessage(id, values, { locale }),
    [locale]
  );
}
