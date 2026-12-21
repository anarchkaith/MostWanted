<?php
define('ABSPATH', __DIR__);
function add_action(...$args) {}
function add_filter(...$args) {}
function register_activation_hook(...$args) {}
function register_deactivation_hook(...$args) {}
function wp_update_post($data) { return $data['ID']; }
function current_time($format) { return '2026-10-20 12:00:00'; }
function wp_strip_all_tags($text) { return strip_tags($text); }
function get_post_meta($id, $key, $single) { return $GLOBALS['profiles'][$id][$key] ?? ''; }
function update_post_meta($id, $key, $value) { $GLOBALS['profiles'][$id][$key] = $value; return true; }
function wp_insert_post($post, $error) { $id = max(array_keys($GLOBALS['profiles'])) + 1; $GLOBALS['profiles'][$id] = []; return $id; }
function get_the_title($id) { return 'Player'; }
function is_wp_error($value) { return $value instanceof WP_Error; }
class WP_Error {
    public function __construct($code, private $message, $data = []) {}
    public function get_error_message() { return $this->message; }
}
class WP_REST_Response {
    public function __construct(public $data, public $status) {}
    public function header($name, $value) {}
}
class PlayerEditRequest {
    public function __construct(private $payload) {}
    public function get_json_params() { return $this->payload; }
}
class PlayerInsightsRequest {
    public function __construct(private $values) {}
    public function get_param($key) { return $this->values[$key] ?? ''; }
}
function get_posts($query) {
    $ids = [];
    foreach ($GLOBALS['profiles'] as $id => $meta) {
        $value = $meta[$query['meta_key']] ?? '';
        $matches = ($query['meta_compare'] ?? '') === 'LIKE'
            ? stripos(serialize($value), $query['meta_value']) !== false
            : $value === $query['meta_value'];
        if ($matches) {
            $ids[] = $id;
        }
    }
    return $query['numberposts'] === 1 ? array_slice($ids, 0, 1) : $ids;
}
require __DIR__ . DIRECTORY_SEPARATOR . 'mostwanted-cpt-rest.php';
function check($condition, $message) {
    if (!$condition) throw new RuntimeException($message);
}
$GLOBALS['profiles'] = [
    1 => [
        '_mw_rid' => '123', '_mw_player_id' => 'RID-123', '_mw_nickname' => 'Before',
        '_mw_nickname_normalized' => 'before',
        '_mw_aliases_history' => [['alias' => 'Before', 'time' => 100]],
        '_mw_avatar_1' => 'https://images.test/old.png', '_mw_avatar_2' => 'https://images.test/second.png',
        '_mw_crews_data' => [['name' => 'OldCrew', 'url' => '']],
    ],
];
mw_merge_player_profile(1, [
    'nickname' => 'After', 'rid' => 123, 'playerId' => 'RID-123', 'time' => 200,
    'aliases' => ['OtherName'], 'avatar1' => 'https://images.test/new.png',
    'crews' => [['name' => 'NewCrew', 'url' => 'https://crew.test/']],
]);
$profile = $GLOBALS['profiles'][1];
check($profile['_mw_nickname'] === 'After', 'Newly reported name updates the profile');
$names = array_column($profile['_mw_aliases_history'], 'time', 'alias');
check($names['Before'] === 100, 'Do not move old names to the new report date');
check($names['After'] === 200 && $names['OtherName'] === 200, 'Record newly reported names');
check($profile['_mw_avatar_1'] === 'https://images.test/new.png', 'Record the new avatar');
check($profile['_mw_avatar_2'] === 'https://images.test/second.png', 'Missing avatars must not erase known values');
check(count($profile['_mw_avatar_history']) === 3, 'Preserve both previous avatars and the new avatar');
check(count($profile['_mw_crews_data']) === 2, 'Retain previous crew affiliations');
mw_merge_player_profile(1, ['nickname' => 'After', 'rid' => 123, 'playerId' => 'RID-123', 'time' => 300]);
check(count($GLOBALS['profiles'][1]['_mw_avatar_history']) === 3, 'Do not duplicate avatar history on subsequent reports');
$names = array_column($GLOBALS['profiles'][1]['_mw_aliases_history'], 'time', 'alias');
check($names['Before'] === 100 && $names['OtherName'] === 200, 'Only refresh names present in the new report');
check($GLOBALS['profiles'][1]['_mw_avatar_1'] === 'https://images.test/new.png', 'Empty reports preserve known avatar URLs');
check(mw_find_player_post('After', 999, 'RID-999') === 0, 'Never merge homonyms with different RIDs');
check(mw_find_player_post('AnotherName', 123, 'RID-123') === 1, 'A name change with the same RID uses the same profile');
check(mw_find_player_post('Before', null, '') === 1, 'Find players by their previously reported names');
check(mw_find_player_post('Before', 999, '') === 0, 'Historical names cannot merge conflicting RIDs');
$actor = ['id' => '123', 'isAdmin' => true];
$edit = static fn($rid, $name, $actor) => mw_rest_player_edit(new PlayerEditRequest([
    'actor' => $actor, 'identity' => ['rid' => (string) $rid],
    'changes' => ['manualName' => $name, 'aliases' => [], 'activeCrew' => ''],
]));
check($edit(456, 'NewPlayer', [])->status === 403, 'Only the administrator may create a player');
check($edit(456, 'bad name', $actor)->status === 400, 'Reject invalid names');
$created = $edit(456, 'NewPlayer', $actor);
check($created->status === 200 && $created->data['player']['manualName'] === 'NewPlayer', 'Create a manual name by RID');
check(mw_find_player_post('newplayer', null, '') === 2, 'Find persisted manual names case-insensitively');
check(mw_find_player_post('', 456, '') === 2, 'Find the same profile by RID');
$by_name = mw_rest_player_insights(new PlayerInsightsRequest(['username' => 'NewPlayer']));
$by_rid = mw_rest_player_insights(new PlayerInsightsRequest(['rid' => '456']));
check($by_name->data['player'] === $by_rid->data['player'], 'Manual name and RID return the same profile');
check(mw_rest_player_insights(new PlayerInsightsRequest(['username' => 'NewPlayer', 'rid' => '999']))->data['player'] === null, 'Never attach a name-only profile to a different RID');
check($edit(999, 'NewPlayer', $actor)->status === 409, 'Reject conflicting name associations');
check($edit('999999999999999999999', 'OtherPlayer', $actor)->status === 400, 'Reject overflowing RIDs');
check(count($GLOBALS['profiles']) === 2, 'Conflict does not create another player');
check($edit(456, '', $actor)->status === 200, 'Manual names can be removed');
check(mw_find_player_post('NewPlayer', null, '') === 0, 'Removed manual names are no longer searchable');
$GLOBALS['profiles'][3] = ['_mw_rid' => '789', '_mw_nickname_normalized' => 'after'];
check(mw_find_player_post('After', null, '') === 0, 'Ambiguous names do not select an arbitrary RID');
check(mw_find_player_post('After', 123, '') === 1, 'Known RID still resolves an ambiguous name');
$crew_request = static fn($rid, $crew, $actor) => mw_rest_player_edit(new PlayerEditRequest([
    'actor' => $actor, 'identity' => ['rid' => (string) $rid],
    'changes' => ['manualCrew' => $crew],
]));
check($crew_request(555, 'humo patriotico23', [])->status === 403, 'Manual crew editing requires an administrator');
check($crew_request(555, 'https://example.com/crew', $actor)->status === 400, 'Reject URLs as crew names');
check($crew_request(555, str_repeat('x', 101), $actor)->status === 400, 'Reject excessively long crew names');
$with_crew = $crew_request(555, 'humo patriotico23', $actor);
check($with_crew->status === 200 && $with_crew->data['player']['manualCrew'] === 'humo patriotico23', 'Create a RID-only profile with a manual crew');
check($with_crew->data['player']['activeCrew'] === '', 'Do not assert that a manual crew is active');
check(mw_rest_player_insights(new PlayerInsightsRequest(['rid' => '555']))->data['player']['manualCrew'] === 'humo patriotico23', 'Manual crew survives later reads');
check($crew_request(555, '', $actor)->data['player']['manualCrew'] === '', 'Manual crew can be removed');
$GLOBALS['profiles'][99] = [
    '_mw_rid' => '262714892',
    '_mw_nickname' => 'Depressedbanzai (RID: 262714892)',
    '_mw_nickname_normalized' => 'depressedbanzai (rid: 262714892)',
];
$correction = mw_rest_player_edit(new PlayerEditRequest([
    'actor' => $actor,
    'identity' => ['rid' => '262714892', 'username' => 'Depressedbanzai'],
    'changes' => ['manualName' => 'depressedbanzaii', 'manualCrew' => 'humo patriotico23'],
]));
check($correction->status === 200, 'A known RID accepts a combined name and crew correction');
check($correction->data['player']['manualName'] === 'depressedbanzaii', 'Return the corrected name');
check($correction->data['player']['manualCrew'] === 'humo patriotico23', 'Return the corrected crew');
check($GLOBALS['profiles'][99]['_mw_nickname'] === 'Depressedbanzai (RID: 262714892)', 'Preserve the historical reported name');
check(mw_find_player_post('depressedbanzaii', null, '') === 99, 'Find the corrected profile by name');
check(mw_find_player_post('', 262714892, '') === 99, 'Find the corrected profile by RID');
echo "OK WordPress profile history, partial updates and RID identity\n";
