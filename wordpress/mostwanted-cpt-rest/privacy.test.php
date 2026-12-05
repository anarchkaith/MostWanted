<?php
define('ABSPATH', __DIR__);
function add_action(...$args) {}
function add_filter(...$args) {}
function register_activation_hook(...$args) {}
function register_deactivation_hook(...$args) {}
function get_the_title($id) { return 'Player'; }
function get_post_meta($id, $key, $single) {
    return $GLOBALS['test_meta'][$key] ?? '';
}
function get_post($id) { return $id === 1 ? (object) ['post_type' => 'mw_report', 'post_status' => 'publish'] : null; }
function wp_slash($value) { return $value; }
function current_time($type) { return '2026-12-05 12:00:00'; }
function update_post_meta($id, $key, $value, $previous = '') {
    if (($GLOBALS['concurrent_vote'] ?? false)) { $GLOBALS['concurrent_vote'] = false; return false; }
    if ($previous !== '' && ($GLOBALS['test_meta'][$key] ?? '') !== $previous) return false;
    $GLOBALS['test_meta'][$key] = $value;
    return true;
}
function add_post_meta($id, $key, $value, $unique) {
    if (isset($GLOBALS['test_meta'][$key])) return false;
    $GLOBALS['test_meta'][$key] = $value;
    return true;
}
class WP_REST_Response {
    public function __construct(public $data, public $status) {}
}
class VoteRequest {
    public function __construct(private $payload, private $id = 1) {}
    public function get_param($key) { return $key === 'id' ? $this->id : null; }
    public function get_json_params() { return $this->payload; }
}
require __DIR__ . DIRECTORY_SEPARATOR . 'mostwanted-cpt-rest.php';

function check($condition, $message) {
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$GLOBALS['test_meta'] = [
    '_mw_report_payload' => [
        'nickname' => 'Player', 'rid' => '123', 'reason' => 'Denuncia',
        'reporter' => ['name' => 'PRIVATE_NAME', 'id' => 'PRIVATE_ID', 'ip' => 'PRIVATE_IP'],
        'ownerDiscordId' => 'PRIVATE_OWNER',
        'privateIdentity' => ['id' => 'PRIVATE_ID', 'email' => 'PRIVATE_EMAIL'],
        'reportedby' => 'PRIVATE_NAME', 'reportadoPor' => 'PRIVATE_NAME',
        'contacto' => 'PRIVATE_CONTACT', 'metadata' => ['reporter' => 'PRIVATE_NAME'],
        'report' => ['reportedby' => 'PRIVATE_NESTED', 'categories' => ['MODDER'], 'analysis' => ['severity' => 'critical', 'summary' => 'Keep nested analysis']],
        'analysis' => ['severidad' => 'critica', 'summary' => 'Keep analysis'],
        'avatar1' => 'avatar.png', 'severity' => 'alta',
        'evidence' => [['url' => 'evidence.png']],
    ],
    '_mw_created_at' => '2026-10-01',
    '_mw_private_identity' => ['email' => 'PRIVATE_EMAIL'],
    '_mw_community_verification' => [
        'up' => 2, 'down' => 1,
        'feedback' => [['author' => 'PRIVATE_VOTER', 'ip' => 'PRIVATE_VOTER_IP', 'reason' => 'Revisar']],
        'votesByVoter' => ['PRIVATE_VOTER' => 'up'],
    ],
];
$before = $GLOBALS['test_meta'];
$report = mw_map_report_item(1);
check(strpos(json_encode($report), 'PRIVATE') === false, 'Public API must not expose reporter identity');
check($GLOBALS['test_meta'] === $before, 'Public serialization must preserve internal attribution');
check($report['nickname'] === 'Player' && $report['rid'] === '123', 'Keep player identity');
check(!isset($report['severity']) && !isset($report['severidad']) && $report['avatar1'] === 'avatar.png', 'Omit retired severity while keeping other metadata');
check(!isset($report['analysis']['severidad']) && !isset($report['report']['analysis']['severity']), 'Omit nested legacy severity');
check($report['analysis']['summary'] === 'Keep analysis' && $report['report']['analysis']['summary'] === 'Keep nested analysis', 'Keep analysis text');
check($report['content'] === 'Denuncia' && count($report['evidence']) === 1, 'Keep reason and evidence');
check($report['communityVerification']['up'] === 2, 'Keep votes');
check($report['communityVerification']['confirmations'][0]['reason'] === 'Revisar', 'Keep vote reasons');
unset($GLOBALS['test_meta']['_mw_report_payload']['reporter']);
$GLOBALS['test_meta']['_mw_reporter'] = ['name' => 'PRIVATE_LEGACY_NAME'];
check(strpos(json_encode(mw_map_report_item(1)), 'PRIVATE') === false, 'Legacy reporter meta stays private');
echo "OK WordPress public report privacy and preserved internal storage\n";
check(mw_resolve_player_rid(['rid' => '', 'playerId' => 'RID-298932732']) === 298932732, 'Recover RID from canonical playerId');
check(mw_resolve_player_rid(['rid' => '999', 'playerId' => 'RID-298932732']) === 999, 'Explicit RID takes precedence');
check(mw_resolve_player_rid(['rid' => '', 'playerId' => 'RID-298932732'], '999') === 999, 'Stored numeric RID takes precedence');
foreach (['TMP-123', 'RID-0', 'RID-123-extra', 'RID-1.5', '123'] as $invalid) {
    check(mw_resolve_player_rid(['playerId' => $invalid]) === null, 'Do not infer identity from arbitrary IDs');
}
$GLOBALS['test_meta']['_mw_report_payload']['rid'] = '';
$GLOBALS['test_meta']['_mw_report_payload']['playerId'] = 'RID-298932732';
$report = mw_map_report_item(1);
check($report['rid'] === '298932732', 'Historical public reports recover RID');
check(strpos(json_encode($report), 'PRIVATE') === false, 'RID recovery preserves reporter privacy');
echo "OK WordPress historical RID normalization\n";
$GLOBALS['test_meta']['_mw_community_verification'] = ['up' => 0, 'down' => 0, 'votesByVoter' => [], 'feedback' => []];
$vote = static fn($id, $type, $reason = '') => mw_rest_report_community_verification(new VoteRequest([
    'voterId' => $id, 'voteType' => $type, 'reason' => $reason, 'voterName' => 'Comunidad',
]));
$first = $vote(str_repeat('a', 64), 'up');
$second = $vote(str_repeat('b', 64), 'up');
check($first->status === 200 && $first->data['voteIdentityVersion'] === 1 && $second->data['communityVerification']['up'] === 2, 'Distinct anonymous browsers retain separate votes');
$changed = $vote(str_repeat('a', 64), 'down', 'No coincide con la evidencia');
check($changed->data['communityVerification']['up'] === 1 && $changed->data['communityVerification']['down'] === 1, 'Changing a browser vote updates both counters');
check($vote('forged', 'up')->status === 400, 'Reject invalid voter identities');
check(mw_rest_report_community_verification(new VoteRequest(['voterId' => str_repeat('c', 64), 'voteType' => 'up'], 999))->status === 404, 'Never vote on an unrelated report for an unknown ID');
$GLOBALS['concurrent_vote'] = true;
check($vote(str_repeat('c', 64), 'up')->status === 409, 'Concurrent changes do not silently overwrite votes');
echo "OK browser voting identity, counters, invalid requests and concurrent changes\n";
