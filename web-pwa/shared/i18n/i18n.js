/* FIREX i18n — Español (default) + English ready */
(function (global) {
  const dicts = {
    es: {
      nav_home: 'Inicio',
      nav_games: 'Juegos',
      nav_catalog: 'Catálogo',
      nav_avatar: 'Avatar',
      nav_friends: 'Amigos',
      nav_messages: 'Mensajes',
      nav_create: 'Crear',
      nav_admin: 'Admin',
      search_placeholder: 'Buscar juegos, usuarios o catálogo...',
      play: 'JUGAR',
      details: 'Detalles',
      favorite: 'Favorito',
      favorited: 'En favoritos',
      free: 'GRATIS',
      get_item: 'CONSEGUIR',
      owned: 'EN INVENTARIO',
      equip: 'Equipar',
      unequip: 'Quitar',
      save_changes: 'Guardar cambios',
      reset_avatar: 'Restaurar predeterminado',
      login: 'Iniciar sesión',
      register: 'Crear cuenta',
      logout: 'Cerrar sesión',
      local_mode_badge: 'MODO LOCAL',
      local_session_label: 'Sesión local (no pública)',
      players_online: 'jugadores',
      visits: 'Visitas',
      creator: 'Creador',
      welcome_back: '¡Hola,',
      featured_games: 'Juegos destacados',
      popular_games: 'Juegos populares',
      recent_games: 'Juegos recientes',
      continue_playing: 'Continuar jugando',
      activity: 'Actividad reciente',
      no_data_yet: 'Todavía no hay elementos disponibles.',
      settings: 'Configuración',
      language: 'Idioma',
      saved: 'Guardado correctamente'
    },
    en: {
      nav_home: 'Home',
      nav_games: 'Games',
      nav_catalog: 'Catalog',
      nav_avatar: 'Avatar',
      nav_friends: 'Friends',
      nav_messages: 'Messages',
      nav_create: 'Create',
      nav_admin: 'Admin',
      search_placeholder: 'Search games, users or catalog...',
      play: 'PLAY',
      details: 'Details',
      favorite: 'Favorite',
      favorited: 'Favorited',
      free: 'FREE',
      get_item: 'GET',
      owned: 'OWNED',
      equip: 'Equip',
      unequip: 'Unequip',
      save_changes: 'Save changes',
      reset_avatar: 'Reset default',
      login: 'Log in',
      register: 'Sign up',
      logout: 'Log out',
      local_mode_badge: 'LOCAL MODE',
      local_session_label: 'Local session (not public)',
      players_online: 'players',
      visits: 'Visits',
      creator: 'Creator',
      welcome_back: 'Hello,',
      featured_games: 'Featured games',
      popular_games: 'Popular games',
      recent_games: 'Recent games',
      continue_playing: 'Continue playing',
      activity: 'Recent activity',
      no_data_yet: 'Nothing here yet.',
      settings: 'Settings',
      language: 'Language',
      saved: 'Saved successfully'
    }
  };

  let currentLang = localStorage.getItem('firex_lang') || 'es';
  if (!dicts[currentLang]) currentLang = 'es';

  global.FirexI18n = {
    getLang() { return currentLang; },
    setLang(lang) {
      if (!dicts[lang]) return;
      currentLang = lang;
      localStorage.setItem('firex_lang', lang);
    },
    t(key) {
      return (dicts[currentLang] && dicts[currentLang][key]) || dicts.es[key] || key;
    }
  };
})(window);
