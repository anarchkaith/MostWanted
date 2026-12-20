<?php
if (!defined('ABSPATH')) exit;

// Ediciones manuales de administración. Se guardan aparte de `_mw_aliases` y
// `_mw_crews_data` porque `mw_report_profile_updates` las recalcula en cada reporte.
const MW_PLAYER_MANUAL_ALIAS_LIMIT = 30;
const MW_PLAYER_ALIAS_MAX_LENGTH = 64;

function mw_player_edit_response($data, $status = 200) {
    $response = new WP_REST_Response($data, $status);
    $response->header('Cache-Control', 'private, no-store');
    return $response;
}

function mw_player_overrides($player_post_id) {
    $overrides = get_post_meta($player_post_id, '_mw_player_overrides', true);
    return is_array($overrides) ? $overrides : [];
}

function mw_player_manual_aliases($player_post_id) {
    $aliases = mw_player_overrides($player_post_id)['aliases'] ?? [];
    if (!is_array($aliases)) return [];
    return array_values(array_filter(array_map('mw_str', $aliases), static function ($alias) {
        return $alias !== '';
    }));
}

function mw_player_manual_name($player_post_id) {
    return mw_str(mw_player_overrides($player_post_id)['manualName'] ?? '');
}

function mw_player_manual_crew($player_post_id) {
    return mw_str(mw_player_overrides($player_post_id)['manualCrew'] ?? '');
}

function mw_player_active_crew_override($player_post_id) {
    $overrides = mw_player_overrides($player_post_id);
    return array_key_exists('activeCrew', $overrides) ? mw_str($overrides['activeCrew']) : null;
}

function mw_player_crew_names($player_post_id) {
    $names = [];
    foreach (mw_safe_meta_array($player_post_id, '_mw_crews_data') as $crew) {
        if (!is_array($crew)) continue;
        $name = mw_str($crew['name'] ?? '') ?: mw_str($crew['raw'] ?? '');
        if ($name !== '') $names[] = $name;
    }
    return $names;
}

function mw_can_edit_player_actor($actor) {
    if (!is_array($actor) || !is_string($actor['id'] ?? null) || !preg_match('/^\d+$/D', $actor['id'])) return false;
    return ($actor['isAdmin'] ?? false) === true;
}

function mw_prepare_player_edit($player_post_id, $input) {
    if (!is_array($input) || array_diff(array_keys($input), ['aliases', 'activeCrew', 'manualName', 'manualCrew'])) {
        return new WP_Error('mw_player_edit', 'Campos de edicion invalidos.', ['status' => 400]);
    }
    $overrides = mw_player_overrides($player_post_id);

    if (array_key_exists('manualName', $input)) {
        $name = is_string($input['manualName']) ? trim($input['manualName']) : null;
        if ($name === null || ($name !== '' && !preg_match('/^[A-Za-z0-9_-]{1,32}$/D', $name))) {
            return new WP_Error('mw_player_edit', 'Nombre de jugador invalido.', ['status' => 400]);
        }
        $overrides['manualName'] = $name;
    }

    if (array_key_exists('manualCrew', $input)) {
        $crew = is_string($input['manualCrew']) ? trim($input['manualCrew']) : null;
        if ($crew === null || mb_strlen($crew) > 100 || ($crew !== ''
            && (!preg_match('/[a-z0-9]/i', $crew) || preg_match('/[\x00-\x1f\x7f<>\/\\\\]/', $crew)))) {
            return new WP_Error('mw_player_edit', 'Nombre de crew invalido.', ['status' => 400]);
        }
        $overrides['manualCrew'] = $crew;
    }

    if (array_key_exists('aliases', $input)) {
        if (!is_array($input['aliases']) || count($input['aliases']) > MW_PLAYER_MANUAL_ALIAS_LIMIT) {
            return new WP_Error('mw_player_edit', 'Lista de alias invalida.', ['status' => 400]);
        }
        $aliases = [];
        $seen = [];
        foreach ($input['aliases'] as $alias) {
            $alias = is_string($alias) ? mw_str($alias) : '';
            if ($alias === '' || mb_strlen($alias) > MW_PLAYER_ALIAS_MAX_LENGTH) {
                return new WP_Error('mw_player_edit', 'Alias invalido.', ['status' => 400]);
            }
            $key = mb_strtolower($alias);
            if (isset($seen[$key])) continue;
            $seen[$key] = true;
            $aliases[] = $alias;
        }
        $overrides['aliases'] = $aliases;
    }

    if (array_key_exists('activeCrew', $input)) {
        if (!is_string($input['activeCrew'])) {
            return new WP_Error('mw_player_edit', 'Crew activo invalido.', ['status' => 400]);
        }
        $wanted = mb_strtolower(mw_str($input['activeCrew']));
        $active = '';
        if ($wanted !== '') {
            foreach (mw_player_crew_names($player_post_id) as $crew_name) {
                if (mb_strtolower($crew_name) === $wanted) {
                    $active = $crew_name;
                    break;
                }
            }
            if ($active === '') {
                return new WP_Error('mw_player_edit', 'El crew no figura en el historial del jugador.', ['status' => 400]);
            }
        }
        $overrides['activeCrew'] = $active;
    }

    return $overrides;
}

function mw_rest_player_edit($request) {
    $payload = $request->get_json_params();
    $payload = is_array($payload) ? $payload : [];
    if (!mw_can_edit_player_actor($payload['actor'] ?? null)) {
        return mw_player_edit_response(['ok' => false, 'error' => 'Solo la administradora puede editar jugadores.'], 403);
    }

    $identity = is_array($payload['identity'] ?? null) ? $payload['identity'] : [];
    $username = mw_str($identity['username'] ?? '');
    $rid_raw = (string) ($identity['rid'] ?? '');
    if ($rid_raw !== '' && (!preg_match('/^[1-9]\d*$/D', $rid_raw)
        || strlen($rid_raw) > strlen((string) PHP_INT_MAX)
        || (strlen($rid_raw) === strlen((string) PHP_INT_MAX) && strcmp($rid_raw, (string) PHP_INT_MAX) > 0))) {
        return mw_player_edit_response(['ok' => false, 'error' => 'RID inválido.'], 400);
    }
    $rid = mw_int_or_null($rid_raw);
    if ($username === '' && $rid === null) {
        return mw_player_edit_response(['ok' => false, 'error' => 'Debes enviar username o rid.'], 400);
    }

    $player_post_id = $rid !== null ? mw_find_player_post('', $rid, '') : mw_find_player_post($username, null, '');
    $name = $payload['changes']['manualName'] ?? null;
    $manual_crew = $payload['changes']['manualCrew'] ?? null;
    if (is_string($manual_crew) && trim($manual_crew) !== '' && $rid === null) {
        return mw_player_edit_response(['ok' => false, 'error' => 'Una crew manual requiere un RID.'], 400);
    }
    if (is_string($name) && trim($name) !== '') {
        if ($rid === null || !preg_match('/^[A-Za-z0-9_-]{1,32}$/D', trim($name))) {
            return mw_player_edit_response(['ok' => false, 'error' => 'Un nombre manual requiere un RID y un nombre válido.'], 400);
        }
        foreach ([
            ['meta_key' => '_mw_nickname_normalized', 'meta_value' => mb_strtolower(trim($name))],
            ['meta_key' => '_mw_manual_name_normalized', 'meta_value' => mb_strtolower(trim($name))],
            ['meta_key' => '_mw_aliases', 'meta_value' => '"' . trim($name) . '"', 'meta_compare' => 'LIKE'],
        ] as $query) {
            $matches = get_posts(array_merge([
                'post_type' => 'mw_player', 'post_status' => 'any', 'numberposts' => -1, 'fields' => 'ids',
            ], $query));
            foreach ($matches as $match) {
                if (intval($match) !== intval($player_post_id)) {
                    return mw_player_edit_response(['ok' => false, 'error' => 'Ese nombre ya pertenece a otra ficha. Revisá la identidad antes de continuar.'], 409);
                }
            }
        }
    }
    if ($player_post_id <= 0) {
        if ($rid === null || ((!is_string($name) || trim($name) === '') && (!is_string($manual_crew) || trim($manual_crew) === ''))) {
            return mw_player_edit_response(['ok' => false, 'error' => 'Para crear la ficha indicá un RID y un nombre o crew.'], 400);
        }
        $validation = mw_prepare_player_edit(0, $payload['changes']);
        if (is_wp_error($validation)) return mw_player_edit_response(['ok' => false, 'error' => $validation->get_error_message()], 400);
        $player_post_id = wp_insert_post([
            'post_type' => 'mw_player', 'post_status' => 'publish',
            'post_title' => mw_build_player_display_title(is_string($name) ? trim($name) : '', $rid),
        ], true);
        if (is_wp_error($player_post_id)) return mw_player_edit_response(['ok' => false, 'error' => 'No se pudo crear la ficha.'], 500);
        if (update_post_meta($player_post_id, '_mw_rid', strval($rid)) === false) {
            return mw_player_edit_response(['ok' => false, 'error' => 'No se pudo guardar el RID de la ficha.'], 500);
        }
    }

    $overrides = mw_prepare_player_edit($player_post_id, $payload['changes'] ?? null);
    if (is_wp_error($overrides)) {
        return mw_player_edit_response(['ok' => false, 'error' => $overrides->get_error_message()], 400);
    }
    $saved = update_post_meta($player_post_id, '_mw_player_overrides', $overrides);
    if ($saved === false && mw_player_overrides($player_post_id) !== $overrides) {
        return mw_player_edit_response(['ok' => false, 'error' => 'No se pudieron guardar los cambios.'], 500);
    }
    if (array_key_exists('manualName', $overrides)) {
        $normalized = mb_strtolower($overrides['manualName']);
        $saved_name = update_post_meta($player_post_id, '_mw_manual_name_normalized', $normalized);
        if ($saved_name === false && get_post_meta($player_post_id, '_mw_manual_name_normalized', true) !== $normalized) {
            return mw_player_edit_response(['ok' => false, 'error' => 'No se pudo actualizar la búsqueda por nombre.'], 500);
        }
    }

    return mw_player_edit_response([
        'ok' => true,
        'found' => true,
        'player' => mw_build_player_insights($player_post_id),
    ]);
}

add_action('rest_api_init', static function () {
    register_rest_route(MW_NAMESPACE, '/players/edit', [
        'methods' => 'POST', 'callback' => 'mw_rest_player_edit', 'permission_callback' => 'mw_can_ingest_reports',
    ]);
});
