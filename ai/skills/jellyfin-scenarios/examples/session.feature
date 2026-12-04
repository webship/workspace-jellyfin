Feature: Signing in to the media server
  As a person with an account on the media server
  I want to sign in and out of its web client
  So that I see only what my account may see

  Scenario: The admin signs in, sees the libraries and signs out
    Given I am signed in to the media server as its admin
    Then I should see the library "Movies" on the media server's home
    And I should see the library "Music" on the media server's home
    When I sign out of the media server
    Then the media server's activity should show "successfully authenticated"
    And the media server should have sent no request outside its address

  Scenario: An account made for the scenario signs in
    Given the media server has a user "webship-viewer"
    And I am signed in to the media server as its admin
    Then the media server should list the user "webship-viewer"
    When I sign out of the media server
    And I am signed in to the media server as "webship-viewer"
    Then I should see the library "Movies" on the media server's home
    And the media server should have sent no request outside its address
